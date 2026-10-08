/**
 * Virtual Boxing bets: real money only, on the same rounds as Virtual Football (bets close 5 seconds before the start; bouts
 * play over 45 seconds; then bets settle). Results come from the virtual-games secret, so nobody can know them in advance, and they
 * are only revealed after the first bell. Winnings use fixed row ids.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { secret } from "./virtual.ts";
import { combinedOdds, DEFAULT_LIMITS, rawPayout, type BetLimits } from "../lib/betting.ts";
import { B_OUTCOMES, bxLabel, bxMatchesFor, bxOdds, bxResultText, bxSimulate, bxWon, type BOutcome, type BResult } from "../lib/vboxing.ts";
import { kickoffOf, rng, roundAt, settlesAt } from "../lib/virtual.ts";

const CLOSE_EARLY_MS = 5_000;
const OUTCOMES: BOutcome[] = B_OUTCOMES;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type BetRow = { user_id: string; round: number; picks: string; stake: number; odds: number; potential: number; status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null };
type BPick = { match: number; outcome: BOutcome; odds: number };

/** Results of round r's bouts, or null before the first bell. */
export async function bxResultsFor(r: number, now = Date.now()): Promise<BResult[] | null> {
  if (now < kickoffOf(r)) return null;
  const s = await secret();
  return bxMatchesFor(r).map((m, i) => bxSimulate(m, rng(createHmac("sha256", s).update(`boxing:${r}:${i}`).digest().readUInt32BE(0))));
}

export type BxPlaceResult = { ok: true; ref: string; potential: number } | { ok: false; error: string };

export async function placeBoxingBet(userId: string, round: number, picks: { match: number; outcome: string; odds: number }[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<BxPlaceResult> {
  const now = Date.now();
  if (round !== roundAt(now) || now >= kickoffOf(round) - CLOSE_EARLY_MS) return { ok: false, error: "Betting on that round has closed. The next round is open now." };
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 4) return { ok: false, error: "Add 1 to 4 picks." };
  const matches = bxMatchesFor(round);
  const seen = new Set<number>();
  const clean: BPick[] = [];
  for (const p of picks) {
    const m = matches[p.match];
    if (!m || !OUTCOMES.includes(p.outcome as BOutcome)) return { ok: false, error: "One of your picks isn't offered." };
    if (seen.has(p.match)) return { ok: false, error: `Only one pick per bout (${m.home} v ${m.away}).` };
    seen.add(p.match);
    const odds = bxOdds(m)[p.outcome as BOutcome];
    if (odds !== p.odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
    clean.push({ match: p.match, outcome: p.outcome as BOutcome, odds });
  }
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  const odds = clean.map((p) => p.odds);
  const potential = rawPayout(stake, odds);
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake or remove a pick.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<BxPlaceResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet balance is ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `VBX-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = clean.length > 1 ? `Virtual Boxing accumulator, ${clean.length} picks` : `Virtual Boxing · ${bxLabel(clean[0]!.outcome, matches[clean[0]!.match]!)}`;
    const a = audit?.(`placed virtual boxing bet ${ref} · round ${round} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("ledger_entries", `xs${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at }),
      op.create("bx_bets", id, { user_id: userId, round, picks: JSON.stringify(clean), stake, odds: combinedOdds(odds), potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, potential };
  });
}

/** Settle open bets (anyone's) whose bouts have finished. */
export async function settleBoxing(now = Date.now()): Promise<number> {
  const open = await listAll<BetRow>("bx_bets", [Q.equal("status", "open"), Q.limit(300)]);
  let done = 0;
  for (const b of open) {
    if (now < settlesAt(b.round)) continue;
    const results = (await bxResultsFor(b.round, now))!;
    const won = (JSON.parse(b.picks) as BPick[]).every((p) => bxWon(p.outcome, results[p.match]!));
    const at = nowIso();
    const ops: Op[] = [op.update("bx_bets", b.$id, { status: won ? "won" : "lost", payout: won ? b.potential : 0, settled_at: at })];
    if (won) {
      ops.push(
        op.create("ledger_entries", `xw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.potential, kind: "vbet_win", status: "completed", ref: `${b.ref}-W`, description: `Virtual Boxing winnings · ${b.ref}`, provider: "virtual", created_at: at }),
        op.create("notifications", newId(), { user_id: b.user_id, title: "Your boxing bet won!", body: `${b.ref} paid ${naira(b.potential)} into your wallet.`, read_at: null, created_at: at }),
      );
    }
    try {
      await transact(ops);
      done++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return done;
}

export type BxBetView = { ref: string; round: number; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; picks: { label: string; match: string; odds: number; won: boolean | null }[] };

export async function myBoxingBets(userId: string, limit = 15): Promise<BxBetView[]> {
  const { rows } = await list<BetRow>("bx_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const results = new Map<number, BResult[] | null>();
  for (const r of new Set(rows.map((b) => b.round))) results.set(r, now >= settlesAt(r) ? await bxResultsFor(r, now) : null);
  return rows.map((b: Row<BetRow>) => {
    const matches = bxMatchesFor(b.round);
    const res = results.get(b.round);
    return {
      ref: b.ref, round: b.round, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
      picks: (JSON.parse(b.picks) as BPick[]).map((p) => {
        const m = matches[p.match]!;
        return { label: bxLabel(p.outcome, m), match: `${m.home} v ${m.away}${res ? ` · ${bxResultText(res[p.match]!, m)}` : ""}`, odds: p.odds, won: res ? bxWon(p.outcome, res[p.match]!) : null };
      }),
    };
  });
}
