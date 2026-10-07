/**
 * Virtual Basketball bets: real money only, on the same rounds as Virtual Football (bets close 5 seconds before tip-off; the games
 * play over 45 seconds; then bets settle). Results come from the virtual-games secret, so nobody can know them in advance, and they
 * are only revealed after tip-off. Winnings use fixed row ids.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { secret } from "./virtual.ts";
import { combinedOdds, DEFAULT_LIMITS, rawPayout, type BetLimits } from "../lib/betting.ts";
import { bbMatchesFor, bbOdds, bbPickLabel, bbSimulate, bbWon, type BOdds, type BResult } from "../lib/vbasket.ts";
import { kickoffOf, rng, roundAt, settlesAt } from "../lib/virtual.ts";

const CLOSE_EARLY_MS = 5_000;
const OUTCOMES: (keyof BOdds)[] = ["home", "away", "over", "under"];
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type BetRow = { user_id: string; round: number; picks: string; stake: number; odds: number; potential: number; status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null };
type BPick = { match: number; outcome: keyof BOdds; odds: number };

/** Results of round r's games, or null before tip-off. */
export async function bbResultsFor(r: number, now = Date.now()): Promise<BResult[] | null> {
  if (now < kickoffOf(r)) return null;
  const s = await secret();
  return bbMatchesFor(r).map((m, i) => bbSimulate(m, rng(createHmac("sha256", s).update(`bball:${r}:${i}`).digest().readUInt32BE(0))));
}

export type BPlaceResult = { ok: true; ref: string; potential: number } | { ok: false; error: string };

export async function placeBasketBet(userId: string, round: number, picks: { match: number; outcome: string; odds: number }[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<BPlaceResult> {
  const now = Date.now();
  if (round !== roundAt(now) || now >= kickoffOf(round) - CLOSE_EARLY_MS) return { ok: false, error: "Betting on that round has closed. The next round is open now." };
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 6) return { ok: false, error: "Add 1 to 6 picks." };
  const matches = bbMatchesFor(round);
  const seen = new Set<number>();
  const clean: BPick[] = [];
  for (const p of picks) {
    const m = matches[p.match];
    if (!m || !OUTCOMES.includes(p.outcome as keyof BOdds)) return { ok: false, error: "One of your picks isn't offered." };
    if (seen.has(p.match)) return { ok: false, error: `Only one pick per game (${m.home} v ${m.away}).` };
    seen.add(p.match);
    const odds = bbOdds(m)[p.outcome as keyof BOdds];
    if (odds !== p.odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
    clean.push({ match: p.match, outcome: p.outcome as keyof BOdds, odds });
  }
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  const odds = clean.map((p) => p.odds);
  const potential = rawPayout(stake, odds);
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake or remove a pick.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<BPlaceResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet balance is ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `VBB-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = clean.length > 1 ? `Virtual Basketball accumulator, ${clean.length} picks` : `Virtual Basketball · ${bbPickLabel(clean[0]!.outcome, matches[clean[0]!.match]!)}`;
    const a = audit?.(`placed virtual basketball bet ${ref} · round ${round} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("ledger_entries", `bs${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at }),
      op.create("bb_bets", id, { user_id: userId, round, picks: JSON.stringify(clean), stake, odds: combinedOdds(odds), potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, potential };
  });
}

/** Settle open bets (anyone's) whose games have finished. */
export async function settleBasket(now = Date.now()): Promise<number> {
  const open = await listAll<BetRow>("bb_bets", [Q.equal("status", "open"), Q.limit(300)]);
  let done = 0;
  for (const b of open) {
    if (now < settlesAt(b.round)) continue;
    const results = (await bbResultsFor(b.round, now))!;
    const matches = bbMatchesFor(b.round);
    const won = (JSON.parse(b.picks) as BPick[]).every((p) => bbWon(p.outcome, results[p.match]!, matches[p.match]!.line));
    const at = nowIso();
    const ops: Op[] = [op.update("bb_bets", b.$id, { status: won ? "won" : "lost", payout: won ? b.potential : 0, settled_at: at })];
    if (won) {
      ops.push(
        op.create("ledger_entries", `bw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.potential, kind: "vbet_win", status: "completed", ref: `${b.ref}-W`, description: `Virtual Basketball winnings · ${b.ref}`, provider: "virtual", created_at: at }),
        op.create("notifications", newId(), { user_id: b.user_id, title: "Your basketball bet won!", body: `${b.ref} paid ${naira(b.potential)} into your wallet.`, read_at: null, created_at: at }),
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

export type BBetView = { ref: string; round: number; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; picks: { label: string; match: string; odds: number; won: boolean | null }[] };

export async function myBasketBets(userId: string, limit = 15): Promise<BBetView[]> {
  const { rows } = await list<BetRow>("bb_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const results = new Map<number, BResult[] | null>();
  for (const r of new Set(rows.map((b) => b.round))) results.set(r, now >= settlesAt(r) ? await bbResultsFor(r, now) : null);
  return rows.map((b: Row<BetRow>) => {
    const matches = bbMatchesFor(b.round);
    const res = results.get(b.round);
    return {
      ref: b.ref, round: b.round, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
      picks: (JSON.parse(b.picks) as BPick[]).map((p) => {
        const m = matches[p.match]!;
        return { label: bbPickLabel(p.outcome, m), match: `${m.home} v ${m.away}${res ? ` · ${res[p.match]!.home}–${res[p.match]!.away}` : ""}`, odds: p.odds, won: res ? bbWon(p.outcome, res[p.match]!, m.line) : null };
      }),
    };
  });
}
