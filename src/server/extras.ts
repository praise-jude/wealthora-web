/**
 * The extras around the games: the growing jackpot, the daily free spin, the "big wins" ticker and the weekly tournament.
 *
 *  - Jackpot: grows by 1% of every games stake (paid by the house, not taken from the member), and each play of ₦100 or more has
 *    a 1 in 50,000 chance to win it all, into the Funding wallet. It then starts again from the starting amount.
 *  - Daily free spin: once a day (Lagos time) a member who has deposited spins the wheel free; the segment × base amount comes as
 *    a free bet. Fixed row id per member per day.
 *  - Big wins: recent real-money wins of ₦1,000 or more, with first name and initial only.
 *  - Tournament: the week's biggest game multipliers (stake ₦200+). Prizes are paid automatically once the week is over, with
 *    fixed row ids, so a week is paid once.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomInt } from "node:crypto";
import { get, getMany, isConflict, newId, nowIso, op, tableName, transact, withLock, type Op } from "./appwrite.ts";
import { freeBetOps } from "./promos.ts";
import { sql } from "./sql.ts";
import { WHEEL } from "../lib/games.ts";
import { weekKey, weekStart } from "../lib/vip.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const DAY = 86_400_000;
const lagosDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);
const shortName = (name: string | undefined) => {
  const parts = (name ?? "Member").trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!;
};

// ---------- Jackpot ----------

export const JACKPOT_ODDS = 50_000;
export const JACKPOT_MIN_STAKE = 100_00;

/** The jackpot now (kobo). `seed` is the starting amount (kobo); 0 means the jackpot is off. */
export async function jackpotAmount(seed: number): Promise<number> {
  if (!seed) return 0;
  const row = await get<{ amount: number }>("jackpot", "games");
  return Math.max(row?.amount ?? seed, seed);
}

/**
 * After a games play: add 1% of the stake to the jackpot, then maybe win it. Returns the amount won (0 almost always).
 * `odds` is only changed by tests.
 */
export async function jackpotAfterPlay(userId: string, stake: number, gameRef: string, seed: number, odds = JACKPOT_ODDS): Promise<number> {
  if (!seed || stake < JACKPOT_MIN_STAKE) return 0;
  const add = Math.floor(stake / 100);
  const t = tableName("jackpot");
  await sql(`INSERT INTO ${t} (id, amount, updated_at) VALUES ('games', $1, $2) ON CONFLICT (id) DO UPDATE SET amount = GREATEST(${t}.amount, $3) + $4, updated_at = $2`, [seed + add, nowIso(), seed, add]);
  if (randomInt(0, odds) !== 0) return 0;
  return withLock("jackpot", async () => {
    const amount = await jackpotAmount(seed);
    const at = nowIso();
    try {
      await transact([
        op.create("ledger_entries", `jw${gameRef}`.slice(0, 80), { user_id: userId, wallet: "funding", amount, kind: "jackpot_win", status: "completed", ref: `${gameRef}-JP`.slice(0, 40), description: "Games jackpot", provider: "games", created_at: at }),
        op.create("jackpot_wins", newId(), { user_id: userId, amount, game_ref: gameRef, created_at: at }),
        op.update("jackpot", "games", { amount: seed, updated_at: at }),
        op.create("notifications", newId(), { user_id: userId, title: "You won the JACKPOT!", body: `${naira(amount)} has been added to your wallet. Congratulations!`, read_at: null, created_at: at }),
      ]);
    } catch (e) {
      if (isConflict(e)) return 0;
      throw e;
    }
    return amount;
  });
}

// ---------- Daily free spin ----------

export type SpinStatus = { on: boolean; eligible: boolean; spunToday: { segment: number; reward: number } | null; base: number };

const hasDeposited = async (userId: string) =>
  Number((await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind = 'deposit' AND status = 'completed'`, [userId])).rows[0]?.n ?? 0) > 0;

export async function spinStatus(userId: string, base: number, now = Date.now()): Promise<SpinStatus> {
  if (!base) return { on: false, eligible: false, spunToday: null, base };
  const [row, eligible] = await Promise.all([get<{ segment: number; reward: number }>("free_spins", `fs${userId}${lagosDay(now).replace(/-/g, "")}`), hasDeposited(userId)]);
  return { on: true, eligible, spunToday: row ? { segment: row.segment, reward: row.reward } : null, base };
}

export type SpinResult = { ok: false; error: string } | { ok: true; segment: number; reward: number };

/** Spin the wheel free, once a Lagos day. `base` is the base amount in kobo. */
export async function takeFreeSpin(userId: string, base: number, now = Date.now()): Promise<SpinResult> {
  if (!base) return { ok: false, error: "The daily free spin is switched off." };
  if (!(await hasDeposited(userId))) return { ok: false, error: "Make your first deposit to unlock the daily free spin." };
  const id = `fs${userId}${lagosDay(now).replace(/-/g, "")}`;
  const segment = randomInt(0, WHEEL.length);
  const reward = Math.floor((WHEEL[segment]! * base) / 100);
  const ops: Op[] = [op.create("free_spins", id, { user_id: userId, segment, reward, created_at: nowIso() })];
  if (reward > 0) ops.push(...freeBetOps({ userId, amount: reward, minOdds: 150, days: 7, source: "promo", note: "Daily free spin" }, `fb${id}`.slice(0, 80)));
  try {
    await transact(ops);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "You've had today's free spin. Come back tomorrow!" };
    throw e;
  }
  return { ok: true, segment, reward };
}

// ---------- Big wins ticker ----------

export type BigWin = { name: string; game: string; amount: number; mult: number | null; at: string };

/** Recent real-money wins of `min` kobo or more, newest first. */
export async function bigWins(limit = 20, min = 1_000_00): Promise<BigWin[]> {
  const T = tableName;
  const r = await sql<{ user_id: string; game: string; amount: number; mult: number | null; at: string }>(
    `SELECT * FROM (
       SELECT user_id, game, payout AS amount, mult, created_at AS at FROM ${T("game_bets")} WHERE payout >= $1
       UNION ALL SELECT user_id, 'mines', payout, mult, settled_at FROM ${T("mines_games")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, game, payout, mult, settled_at FROM ${T("card_games")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'rocket', payout, cashout, settled_at FROM ${T("crash_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'lucky6', payout, mult, settled_at FROM ${T("lotto_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'basketball', payout, odds, settled_at FROM ${T("bb_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'virtual', payout, odds, settled_at FROM ${T("virtual_bets")} WHERE wallet = 'real' AND status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'sports', payout, odds, settled_at FROM ${T("bets")} WHERE wallet = 'real' AND status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'jackpot', amount, NULL, created_at FROM ${T("jackpot_wins")}
     ) w WHERE at IS NOT NULL AND at > $2 ORDER BY at DESC LIMIT ${Math.max(1, Math.min(50, limit))}`,
    [min, new Date(Date.now() - 7 * DAY).toISOString()],
  );
  const users = await getMany<{ name: string }>("users", [...new Set(r.rows.map((x) => x.user_id))]);
  return r.rows.map((x) => ({ name: shortName(users.get(x.user_id)?.name), game: x.game, amount: Number(x.amount), mult: x.mult == null ? null : Number(x.mult), at: String(x.at) }));
}

// ---------- Weekly tournament ----------

export type TournamentRow = { userId: string; name: string; mult: number; game: string; at: string };
export const TOURNAMENT_MIN_STAKE = 200_00;

/** The week's best multiplier per member across the games (stake ₦200+), best first. Ties: earliest first. */
export async function tournamentBoard(start: number, limit = 10): Promise<TournamentRow[]> {
  const T = tableName;
  const from = new Date(start).toISOString(), to = new Date(start + 7 * DAY).toISOString();
  const r = await sql<{ user_id: string; mult: number; game: string; at: string }>(
    `SELECT DISTINCT ON (user_id) user_id, mult, game, at FROM (
       SELECT user_id, mult, game, created_at AS at FROM ${T("game_bets")} WHERE stake >= $1 AND payout > 0 AND created_at >= $2 AND created_at < $3
       UNION ALL SELECT user_id, mult, 'mines', settled_at FROM ${T("mines_games")} WHERE status = 'won' AND stake >= $1 AND created_at >= $2 AND created_at < $3
       UNION ALL SELECT user_id, mult, game, settled_at FROM ${T("card_games")} WHERE status = 'won' AND stake >= $1 AND created_at >= $2 AND created_at < $3
       UNION ALL SELECT user_id, cashout, 'rocket', settled_at FROM ${T("crash_bets")} WHERE status = 'won' AND stake >= $1 AND created_at >= $2 AND created_at < $3
     ) x ORDER BY user_id, mult DESC, at ASC`,
    [TOURNAMENT_MIN_STAKE, from, to],
  );
  const rows = r.rows.map((x) => ({ ...x, mult: Number(x.mult), at: String(x.at) })).sort((a, b) => b.mult - a.mult || a.at.localeCompare(b.at)).slice(0, limit);
  const users = await getMany<{ name: string }>("users", rows.map((x) => x.user_id));
  return rows.map((x) => ({ userId: x.user_id, name: shortName(users.get(x.user_id)?.name), mult: x.mult, game: x.game, at: x.at }));
}

/** Pay last week's prizes (kobo) if not paid yet. Safe to call on every page view: fixed ids and a lock. Returns how many were paid now. */
export async function payTournamentIfDue(prizes: number[], now = Date.now()): Promise<number> {
  if (!prizes.some((p) => p > 0)) return 0;
  const last = weekStart(now) - 7 * DAY;
  const key = weekKey(last).replace(/-/g, "");
  if (await get("settings", `tournamentPaid${key}`)) return 0;
  return withLock(`tournament:${key}`, async () => {
    if (await get("settings", `tournamentPaid${key}`)) return 0;
    const board = await tournamentBoard(last, prizes.length);
    const at = nowIso();
    const ops: Op[] = [op.create("settings", `tournamentPaid${key}`, { value: String(board.length), updated_by: null, updated_at: at })];
    board.forEach((w, i) => {
      const amount = prizes[i] ?? 0;
      if (!amount) return;
      ops.push(
        op.create("ledger_entries", `tp${key}${i}`, { user_id: w.userId, wallet: "funding", amount, kind: "tournament_prize", status: "completed", ref: `TRN-${key}-${i + 1}`, description: `Games tournament, week of ${weekKey(last)}: place ${i + 1}`, provider: "games", created_at: at }),
        op.create("notifications", newId(), { user_id: w.userId, title: `You placed ${i + 1}${["st", "nd", "rd"][i] ?? "th"} in the games tournament!`, body: `Your ${(w.mult / 100).toFixed(2)}x win earned ${naira(amount)}, now in your wallet.`, read_at: null, created_at: at }),
      );
    });
    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return 0;
      throw e;
    }
    return board.length;
  });
}

