/**
 * Virtual Football on the server: secret results, placing bets and settling them. See lib/virtual.ts for the schedule and odds.
 *
 * Money follows the site: real money (Funding wallet, ledger_entries) only when BOTH Real-money betting and Real-money virtual games
 * are switched on in Admin → Settings; otherwise play money (play_entries). A bet is paid by a row with a fixed id, so it can never
 * be paid twice. Results are worked out from a server-only secret and the round number, and are never given out before kick-off.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { create, get, isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn, type BetMode } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { combinedOdds, DEFAULT_LIMITS, rawPayout, type BetLimits } from "../lib/betting.ts";
import { kickoffOf, matchesFor, oddsFor, roundAt, rng, settlesAt, simulate, vPickLabel, vWon, type VOdds, type VResult } from "../lib/virtual.ts";

const OUTCOMES: (keyof VOdds)[] = ["home", "draw", "away", "over", "under"];
/** Betting on a round closes this long before kick-off, so a bet can't race the whistle. */
const CLOSE_EARLY_MS = 5_000;
const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

let cachedSecret: string | null = null;
/** VIRTUAL_SECRET, else a random secret made once and kept in the settings table. Never sent to browsers. */
export async function secret(): Promise<string> {
  if (process.env.VIRTUAL_SECRET) return process.env.VIRTUAL_SECRET;
  if (cachedSecret) return cachedSecret;
  const row = await get<{ value: string }>("settings", "virtualSecret");
  if (row) return (cachedSecret = row.value);
  const value = randomBytes(32).toString("hex");
  try {
    await create("settings", "virtualSecret", { value, updated_by: null, updated_at: nowIso() });
    return (cachedSecret = value);
  } catch (e) {
    if (!isConflict(e)) throw e;
    return (cachedSecret = (await get<{ value: string }>("settings", "virtualSecret"))!.value);
  }
}

/** The results of round r. Null before kick-off, so they can never leak early. */
export async function resultsFor(r: number, now = Date.now()): Promise<VResult[] | null> {
  if (now < kickoffOf(r)) return null;
  const s = await secret();
  return matchesFor(r).map((m, i) => simulate(m, rng(createHmac("sha256", s).update(`${r}:${i}`).digest().readUInt32BE(0))));
}

type VBetRow = {
  user_id: string; wallet: string; round: number; picks: string; stake: number; odds: number; potential: number; status: string; payout: number | null;
  ref: string; created_at: string; settled_at: string | null;
};
type VPick = { match: number; outcome: keyof VOdds; odds: number };

export type VPlaceResult = { ok: true; ref: string; potential: number } | { ok: false; error: string };

/** Place a Virtual Football bet on the round now taking bets. `picks` use match numbers 0–7 of that round. */
export async function placeVirtualBet(userId: string, round: number, picks: { match: number; outcome: string; odds: number }[], stake: number, mode: BetMode, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<VPlaceResult> {
  const now = Date.now();
  if (round !== roundAt(now) || now >= kickoffOf(round) - CLOSE_EARLY_MS) return { ok: false, error: "Betting on that round has closed. The next round is open now." };
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 8) return { ok: false, error: "Add 1 to 8 picks." };
  const matches = matchesFor(round);
  const seen = new Set<number>();
  const clean: VPick[] = [];
  for (const p of picks) {
    const m = matches[p.match];
    if (!m || !OUTCOMES.includes(p.outcome as keyof VOdds)) return { ok: false, error: "One of your picks isn't offered." };
    if (seen.has(p.match)) return { ok: false, error: `Only one pick per match (${m.home} v ${m.away}).` };
    seen.add(p.match);
    const odds = oddsFor(m)[p.outcome as keyof VOdds];
    if (odds !== p.odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
    clean.push({ match: p.match, outcome: p.outcome as keyof VOdds, odds });
  }
  if (!Number.isInteger(stake) || stake < limits.minStake) return { ok: false, error: `The minimum stake is ${naira(limits.minStake)}.` };
  if (stake > limits.maxStake) return { ok: false, error: `The maximum stake is ${naira(limits.maxStake)}.` };
  const odds = clean.map((p) => p.odds);
  const potential = rawPayout(stake, odds);
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake or remove a pick.` };
  const blocked = await rgBetBlock(userId, mode, stake, false);
  if (blocked) return { ok: false, error: blocked };
  const real = mode === "real";

  return withLock(real ? `funding:${userId}` : `play:${userId}`, async (): Promise<VPlaceResult> => {
    const balance = await betBalance(userId, mode);
    if (balance < stake) return { ok: false, error: real ? `Your wallet balance is ${naira(balance)}, which is less than this stake.` : `Your demo balance is ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `VRT-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = clean.length > 1 ? `Virtual accumulator, ${clean.length} picks` : `Virtual · ${vPickLabel(clean[0]!.outcome, matches[clean[0]!.match]!)}`;
    const a = audit?.(`placed virtual bet ${ref} · round ${round} · ${clean.length} pick${clean.length > 1 ? "s" : ""} · stake ${naira(stake)}${real ? "" : " (demo)"}`, ref);
    await transact([
      real
        ? op.create("ledger_entries", newId(), { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at })
        : op.create("play_entries", newId(), { user_id: userId, amount: -stake, kind: "v_stake", ref, description: what.slice(0, 290), created_at: at }),
      op.create("virtual_bets", id, { user_id: userId, wallet: mode, round, picks: JSON.stringify(clean), stake, odds: combinedOdds(odds), potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, potential };
  });
}

/** Settle a member's Virtual Football bets whose matches have finished. Safe to call often: each bet is paid once. */
export async function settleVirtual(userId: string, now = Date.now()): Promise<number> {
  const open = await listAll<VBetRow>("virtual_bets", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  let done = 0;
  for (const b of open) {
    if (now < settlesAt(b.round)) continue;
    const results = (await resultsFor(b.round, now))!;
    const picks = JSON.parse(b.picks) as VPick[];
    const won = picks.every((p) => vWon(p.outcome, results[p.match]!));
    const at = nowIso();
    const real = b.wallet === "real";
    const ops: Op[] = [op.update("virtual_bets", b.$id, { status: won ? "won" : "lost", payout: won ? b.potential : 0, settled_at: at })];
    if (won) {
      ops.push(
        real
          ? op.create("ledger_entries", `vw${b.$id}`, { user_id: userId, wallet: "funding", amount: b.potential, kind: "vbet_win", status: "completed", ref: `${b.ref}-W`, description: `Virtual winnings · ${b.ref}`, provider: "virtual", created_at: at })
          : op.create("play_entries", `vw${b.$id}`, { user_id: userId, amount: b.potential, kind: "v_win", ref: `${b.ref}-W`, description: `Virtual winnings · ${b.ref}`, created_at: at }),
      );
    }
    try {
      await transact(ops);
      done++;
    } catch (e) {
      if (!isConflict(e)) throw e; // Settled a moment ago by another request.
    }
  }
  return done;
}

export type VBetView = { id: string; ref: string; round: number; demo: boolean; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; picks: { label: string; match: string; odds: number; won: boolean | null }[] };

/** A member's latest Virtual Football bets, newest first, with each pick ticked or crossed once its round has finished. */
/** A member's virtual bets, newest first. With mode "real", old play-money bets are left out. */
export async function listVirtualBets(userId: string, limit = 15, mode?: BetMode): Promise<VBetView[]> {
  const { rows } = await list<VBetRow>("virtual_bets", [Q.equal("user_id", userId), ...(mode === "real" ? [Q.equal("wallet", "real")] : []), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const results = new Map<number, VResult[] | null>();
  for (const r of new Set(rows.map((b) => b.round))) results.set(r, now >= settlesAt(r) ? await resultsFor(r, now) : null);
  return rows.map((b: Row<VBetRow>) => {
    const matches = matchesFor(b.round);
    const res = results.get(b.round);
    return {
      id: b.$id, ref: b.ref, round: b.round, demo: b.wallet !== "real", stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
      picks: (JSON.parse(b.picks) as VPick[]).map((p) => {
        const m = matches[p.match]!;
        const r = res?.[p.match];
        return { label: vPickLabel(p.outcome, m), match: `${m.home} v ${m.away}${r ? ` · ${r.home}–${r.away}` : ""}`, odds: p.odds, won: r ? vWon(p.outcome, r) : null };
      }),
    };
  });
}
