/**
 * Instant Virtual Football (like Bet9ja's and SportyBet's instant virtuals): each member has their own board of 8 matches; they
 * pick, stake and press Play, and the whole board is played and settled at once. Real money only.
 *
 * The board a member sees is their next board number (how many instant tickets they have played, from a per-member offset), so
 * nobody can pick between boards. Results come from the virtual-games secret, worked out only when the ticket is placed, and the
 * ticket's row id is fixed per member and board, so one board can be played once. Stake and winnings are written together.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash, createHmac, randomBytes } from "node:crypto";
import { list, nowIso, op, Q, tableName, transact, withLock, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { secret } from "./virtual.ts";
import { combinedOdds, DEFAULT_LIMITS, rawPayout, type BetLimits } from "../lib/betting.ts";
import { matchesFor, oddsFor, rng, simulate, vPickLabel, vWon, type VMatch, type VOdds, type VResult } from "../lib/virtual.ts";

const OUTCOMES: (keyof VOdds)[] = ["home", "draw", "away", "over", "under"];
const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type Row0 = { user_id: string; board: number; picks: string; results: string; stake: number; odds: number; potential: number; status: string; payout: number; ref: string; created_at: string };
type IPick = { match: number; outcome: keyof VOdds; odds: number };

/** A member's next board number: a per-member starting point plus the tickets they have played. */
export async function nextBoard(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("iv_bets")} WHERE user_id = $1`, [userId]);
  const offset = createHash("sha256").update(`instant:${userId}`).digest().readUInt32BE(0) % 1_000_000_000;
  return 1_000_000_000 + offset + Number(r.rows[0]?.n ?? 0);
}

export const boardMatches = (board: number): (VMatch & { odds: VOdds })[] => matchesFor(board).map((m) => ({ ...m, odds: oddsFor(m) }));

async function boardResults(userId: string, board: number): Promise<VResult[]> {
  const s = await secret();
  return matchesFor(board).map((m, i) => simulate(m, rng(createHmac("sha256", s).update(`instant:${userId}:${board}:${i}`).digest().readUInt32BE(0))));
}

export type InstantResult =
  | { ok: false; error: string }
  | { ok: true; ref: string; won: boolean; payout: number; potential: number; balance: number; results: VResult[]; picks: { match: number; outcome: string; won: boolean }[] };

export async function playInstant(userId: string, board: number, picks: { match: number; outcome: string; odds: number }[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<InstantResult> {
  if (!Array.isArray(picks) || picks.length < 1 || picks.length > 8) return { ok: false, error: "Add 1 to 8 picks." };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<InstantResult> => {
    if (board !== (await nextBoard(userId))) return { ok: false, error: "This board has already been played. Here is a new one." };
    const matches = boardMatches(board);
    const seen = new Set<number>();
    const clean: IPick[] = [];
    for (const p of picks) {
      const m = matches[p.match];
      if (!m || !OUTCOMES.includes(p.outcome as keyof VOdds)) return { ok: false, error: "One of your picks isn't offered." };
      if (seen.has(p.match)) return { ok: false, error: `Only one pick per match (${m.home} v ${m.away}).` };
      seen.add(p.match);
      if (m.odds[p.outcome as keyof VOdds] !== p.odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
      clean.push({ match: p.match, outcome: p.outcome as keyof VOdds, odds: p.odds });
    }
    const potential = rawPayout(stake, clean.map((p) => p.odds));
    if (potential > limits.maxPayout) return { ok: false, error: `This ticket would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake or remove a pick.` };
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };

    const results = await boardResults(userId, board);
    const marks = clean.map((p) => ({ match: p.match, outcome: p.outcome, won: vWon(p.outcome, results[p.match]!) }));
    const won = marks.every((x) => x.won);
    const payout = won ? potential : 0;
    const ref = `IVF-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const id = `iv${createHash("sha256").update(`${userId}:${board}`).digest("hex").slice(0, 30)}`;
    const what = clean.length > 1 ? `Instant Virtual accumulator, ${clean.length} picks` : `Instant Virtual · ${vPickLabel(clean[0]!.outcome, matches[clean[0]!.match]!)}`;
    const a = audit?.(`played instant virtual ${ref} · board ${board} · stake ${naira(stake)} · ${won ? `won ${naira(payout)}` : "lost"}`, ref);
    await transact([
      op.create("iv_bets", id, { user_id: userId, board, picks: JSON.stringify(clean), results: JSON.stringify(results.map((r) => [r.home, r.away])), stake, odds: combinedOdds(clean.map((p) => p.odds)), potential, status: won ? "won" : "lost", payout, ref, created_at: at }),
      op.create("ledger_entries", `is${id}`.slice(0, 80), { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at }),
      ...(won ? [op.create("ledger_entries", `iw${id}`.slice(0, 80), { user_id: userId, wallet: "funding", amount: payout, kind: "vbet_win", status: "completed", ref: `${ref}-W`, description: `Instant Virtual winnings · ${ref}`, provider: "virtual", created_at: at })] : []),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, won, payout, potential, balance: balance - stake + payout, results, picks: marks };
  });
}

export type InstantTicket = { ref: string; stake: number; odds: number; status: string; payout: number; createdAt: string; picks: { label: string; score: string; won: boolean }[] };
export async function myInstant(userId: string, limit = 10): Promise<InstantTicket[]> {
  const { rows } = await list<Row0>("iv_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((b: Row<Row0>) => {
    const ms = matchesFor(b.board);
    const res = JSON.parse(b.results) as [number, number][];
    return {
      ref: b.ref, stake: b.stake, odds: b.odds, status: b.status, payout: b.payout, createdAt: b.created_at,
      picks: (JSON.parse(b.picks) as IPick[]).map((p) => {
        const m = ms[p.match]!, [h, a] = res[p.match]!;
        return { label: vPickLabel(p.outcome, m), score: `${m.home} ${h}–${a} ${m.away}`, won: vWon(p.outcome, { home: h, away: a }) };
      }),
    };
  });
}
