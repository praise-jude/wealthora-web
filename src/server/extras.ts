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
       UNION ALL SELECT user_id, 'jet', payout, cashout, settled_at FROM ${T("jet_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'danfo', payout, cashout, settled_at FROM ${T("danfo_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'lucky6', payout, mult, settled_at FROM ${T("lotto_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'basketball', payout, odds, settled_at FROM ${T("bb_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, CASE WHEN kind = 'dogs' THEN 'greyhounds' WHEN kind = 'ludo' THEN 'ludo' ELSE 'horses' END, payout, odds, settled_at FROM ${T("vr_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'cup', payout, odds, settled_at FROM ${T("cup_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'keno80', payout, mult, settled_at FROM ${T("keno_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'livewheel', payout, value * 100, settled_at FROM ${T("wheel_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'tennis', payout, odds, settled_at FROM ${T("tn_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'lotto90', payout, mult, settled_at FROM ${T("l90_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'boxing', payout, odds, settled_at FROM ${T("bx_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'ayo', payout, odds, settled_at FROM ${T("ay_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'specials', payout, odds, settled_at FROM ${T("sp_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'instant', payout, odds, created_at FROM ${T("iv_bets")} WHERE status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'virtual', payout, odds, settled_at FROM ${T("virtual_bets")} WHERE wallet = 'real' AND status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'sports', payout, odds, settled_at FROM ${T("bets")} WHERE wallet = 'real' AND status = 'won' AND payout >= $1
       UNION ALL SELECT user_id, 'jackpot', amount, NULL, created_at FROM ${T("jackpot_wins")}
     ) w WHERE at IS NOT NULL AND at > $2 ORDER BY at DESC LIMIT ${Math.max(1, Math.min(50, limit))}`,
    [min, new Date(Date.now() - 7 * DAY).toISOString()],
  );
  const users = await getMany<{ name: string; email: string }>("users", [...new Set(r.rows.map((x) => x.user_id))]);
  // Test accounts (engine check, staging) never appear in public lists.
  return r.rows
    .filter((x) => !users.get(x.user_id)?.email?.endsWith("@wealthora.test"))
    .map((x) => ({ name: shortName(users.get(x.user_id)?.name), game: x.game, amount: Number(x.amount), mult: x.mult == null ? null : Number(x.mult), at: String(x.at) }));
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
       UNION ALL SELECT user_id, cashout, 'jet', settled_at FROM ${T("jet_bets")} WHERE status = 'won' AND stake >= $1 AND created_at >= $2 AND created_at < $3
       UNION ALL SELECT user_id, cashout, 'danfo', settled_at FROM ${T("danfo_bets")} WHERE status = 'won' AND stake >= $1 AND created_at >= $2 AND created_at < $3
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


// ---------- Weekly sports prize race ----------

export type SportsRaceRow = { userId: string; name: string; odds: number; payout: number; at: string };

/** This week's winning real-money sports bets with the highest odds (one per member, stake ₦200+, no free bets, no agent bets). */
export async function sportsRaceBoard(start: number, limit = 10): Promise<SportsRaceRow[]> {
  const from = new Date(start).toISOString(), to = new Date(start + 7 * DAY).toISOString();
  const r = await sql<{ user_id: string; odds: number; payout: number; at: string }>(
    `SELECT DISTINCT ON (user_id) user_id, odds, payout, settled_at AS at FROM ${tableName("bets")}
     WHERE wallet = 'real' AND status = 'won' AND free_bet_id IS NULL AND placed_by IS NULL AND stake >= $1 AND settled_at >= $2 AND settled_at < $3
     ORDER BY user_id, odds DESC, settled_at ASC`,
    [TOURNAMENT_MIN_STAKE, from, to],
  );
  const rows = r.rows.map((x) => ({ ...x, odds: Number(x.odds), payout: Number(x.payout), at: String(x.at) })).sort((a, b) => b.odds - a.odds || a.at.localeCompare(b.at)).slice(0, limit);
  const users = await getMany<{ name: string }>("users", rows.map((x) => x.user_id));
  return rows.map((x) => ({ userId: x.user_id, name: shortName(users.get(x.user_id)?.name), odds: x.odds, payout: x.payout, at: x.at }));
}

/** Pay last week's sports prizes once (fixed ids, a lock and a marker row). */
export async function paySportsRaceIfDue(prizes: number[], now = Date.now()): Promise<number> {
  if (!prizes.some((p) => p > 0)) return 0;
  const last = weekStart(now) - 7 * DAY;
  const key = weekKey(last).replace(/-/g, "");
  if (await get("settings", `sportsRacePaid${key}`)) return 0;
  return withLock(`sportsrace:${key}`, async () => {
    if (await get("settings", `sportsRacePaid${key}`)) return 0;
    const board = await sportsRaceBoard(last, prizes.length);
    const at = nowIso();
    const ops: Op[] = [op.create("settings", `sportsRacePaid${key}`, { value: String(board.length), updated_by: null, updated_at: at })];
    board.forEach((w, i) => {
      const amount = prizes[i] ?? 0;
      if (!amount) return;
      ops.push(
        op.create("ledger_entries", `sr${key}${i}`, { user_id: w.userId, wallet: "funding", amount, kind: "tournament_prize", status: "completed", ref: `SPR-${key}-${i + 1}`, description: `Sports prize race, week of ${weekKey(last)}: place ${i + 1}`, provider: "promo", created_at: at }),
        op.create("notifications", newId(), { user_id: w.userId, title: `You placed ${i + 1}${["st", "nd", "rd"][i] ?? "th"} in the sports prize race!`, body: `Your winning bet at odds of ${(w.odds / 100).toFixed(2)} earned ${naira(amount)}, now in your wallet.`, read_at: null, created_at: at }),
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

// ---------- Referral share of friends' games ----------

/**
 * Each week, pay referrers `bps` (100 = 1%) of what the friends they referred staked in the games the week before. Once a week
 * (marker row, fixed ids). Games here = instant games, Mines, card games, Rocket, Lucky 6 and the virtual sports.
 */
export async function payReferralGamesIfDue(bps: number, now = Date.now()): Promise<number> {
  if (!bps) return 0;
  const last = weekStart(now) - 7 * DAY;
  const key = weekKey(last).replace(/-/g, "");
  if (await get("settings", `refGamesPaid${key}`)) return 0;
  return withLock(`refgames:${key}`, async () => {
    if (await get("settings", `refGamesPaid${key}`)) return 0;
    const T = tableName;
    const from = new Date(last).toISOString(), to = new Date(last + 7 * DAY).toISOString();
    const r = await sql<{ referrer: string; staked: number }>(
      `SELECT u.referred_by AS referrer, SUM(s.stake)::bigint AS staked FROM (
         SELECT user_id, stake FROM ${T("game_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("mines_games")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("card_games")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("crash_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("jet_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("danfo_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("lotto_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("bb_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("vr_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("cup_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("keno_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("wheel_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("tn_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("l90_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("bx_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("ay_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("sp_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("iv_bets")} WHERE created_at >= $1 AND created_at < $2
         UNION ALL SELECT user_id, stake FROM ${T("virtual_bets")} WHERE wallet = 'real' AND created_at >= $1 AND created_at < $2
       ) s JOIN ${T("users")} u ON u.id = s.user_id
       WHERE u.referred_by IS NOT NULL AND u.referred_by <> s.user_id GROUP BY u.referred_by`,
      [from, to],
    );
    const at = nowIso();
    const ops: Op[] = [op.create("settings", `refGamesPaid${key}`, { value: String(r.rows.length), updated_by: null, updated_at: at })];
    for (const x of r.rows) {
      const amount = Math.floor((Number(x.staked) * bps) / 10_000);
      if (amount < 1_00) continue;
      ops.push(
        op.create("ledger_entries", `rf${key}${x.referrer}`.slice(0, 80), { user_id: x.referrer, wallet: "funding", amount, kind: "referral_games", status: "completed", ref: `RFG-${key}-${x.referrer.slice(0, 6).toUpperCase()}`, description: `Your share of friends' games, week of ${weekKey(last)}`, provider: "promo", created_at: at }),
        op.create("notifications", newId(), { user_id: x.referrer, title: "Referral earnings paid", body: `Friends you invited played games last week. Your ${(bps / 100).toFixed(2)}% share, ${naira(amount)}, is in your wallet.`, read_at: null, created_at: at }),
      );
    }
    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return 0;
      throw e;
    }
    return ops.length - 1;
  });
}

// ---------- Admin: games report ----------

export type GameReportRow = { game: string; plays: number; players: number; staked: number; paid: number };

/** Stakes, payouts and players per game since `sinceMs`. Settled or not: stakes are taken at play time. */
export async function gamesReport(sinceMs: number): Promise<GameReportRow[]> {
  const T = tableName;
  const r = await sql<{ game: string; plays: number; players: number; staked: number; paid: number }>(
    `SELECT game, COUNT(*)::bigint AS plays, COUNT(DISTINCT user_id)::bigint AS players, COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(paid), 0)::bigint AS paid FROM (
       SELECT game, user_id, stake, payout AS paid FROM ${T("game_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'mines', user_id, stake, COALESCE(payout, 0) FROM ${T("mines_games")} WHERE created_at >= $1
       UNION ALL SELECT game, user_id, stake, COALESCE(payout, 0) FROM ${T("card_games")} WHERE created_at >= $1
       UNION ALL SELECT 'rocket', user_id, stake, COALESCE(payout, 0) FROM ${T("crash_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'jet', user_id, stake, COALESCE(payout, 0) FROM ${T("jet_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'danfo', user_id, stake, COALESCE(payout, 0) FROM ${T("danfo_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'lucky6', user_id, stake, COALESCE(payout, 0) FROM ${T("lotto_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'basketball', user_id, stake, COALESCE(payout, 0) FROM ${T("bb_bets")} WHERE created_at >= $1
       UNION ALL SELECT CASE WHEN kind = 'dogs' THEN 'greyhounds' WHEN kind = 'ludo' THEN 'ludo' ELSE 'horses' END, user_id, stake, COALESCE(payout, 0) FROM ${T("vr_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'cup', user_id, stake, COALESCE(payout, 0) FROM ${T("cup_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'keno80', user_id, stake, COALESCE(payout, 0) FROM ${T("keno_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'livewheel', user_id, stake, COALESCE(payout, 0) FROM ${T("wheel_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'tennis', user_id, stake, COALESCE(payout, 0) FROM ${T("tn_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'lotto90', user_id, stake, COALESCE(payout, 0) FROM ${T("l90_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'boxing', user_id, stake, COALESCE(payout, 0) FROM ${T("bx_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'ayo', user_id, stake, COALESCE(payout, 0) FROM ${T("ay_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'specials', user_id, stake, COALESCE(payout, 0) FROM ${T("sp_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'instant', user_id, stake, COALESCE(payout, 0) FROM ${T("iv_bets")} WHERE created_at >= $1
       UNION ALL SELECT 'virtual', user_id, stake, COALESCE(payout, 0) FROM ${T("virtual_bets")} WHERE wallet = 'real' AND created_at >= $1
     ) x GROUP BY game ORDER BY staked DESC`,
    [new Date(sinceMs).toISOString()],
  );
  return r.rows.map((x) => ({ game: x.game, plays: Number(x.plays), players: Number(x.players), staked: Number(x.staked), paid: Number(x.paid) }));
}

/** Money paid by the house outside the games' own results: jackpots, tournament and race prizes, referral shares. */
export async function promoCosts(sinceMs: number): Promise<{ kind: string; amount: number }[]> {
  const r = await sql<{ kind: string; amount: number }>(
    `SELECT kind, COALESCE(SUM(amount), 0)::bigint AS amount FROM ${tableName("ledger_entries")} WHERE kind IN ('jackpot_win', 'tournament_prize', 'referral_games', 'tipster_share', 'promo_bonus') AND created_at >= $1 GROUP BY kind`,
    [new Date(sinceMs).toISOString()],
  );
  return r.rows.map((x) => ({ kind: x.kind, amount: Number(x.amount) }));
}

// ---------- Daily login rewards (7-day calendar) ----------

/** Day 1 to day 7 of a streak, as multiples of the base amount: day 7 is the big one. */
export const LOGIN_STEPS = [1, 1, 2, 2, 3, 4, 10];

export type LoginCalendar = { on: boolean; eligible: boolean; claimedToday: boolean; day: number; rewards: number[]; streak: number };

const yesterday = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) - DAY).toISOString().slice(0, 10);

/** Where a member is in the calendar: today's step (1–7) and whether it is claimed. `base` in kobo; 0 = off. */
export async function loginCalendar(userId: string, base: number, now = Date.now()): Promise<LoginCalendar> {
  const rewards = LOGIN_STEPS.map((m) => m * base);
  if (!base) return { on: false, eligible: false, claimedToday: false, day: 1, rewards, streak: 0 };
  const today = lagosDay(now);
  const [last, eligible] = await Promise.all([
    sql<{ day: string; step: number }>(`SELECT day, step FROM ${tableName("login_rewards")} WHERE user_id = $1 ORDER BY day DESC LIMIT 1`, [userId]),
    hasDeposited(userId),
  ]);
  const row = last.rows[0];
  if (row?.day === today) return { on: true, eligible, claimedToday: true, day: Number(row.step), rewards, streak: Number(row.step) };
  const next = row && row.day === yesterday(today) ? (Number(row.step) % 7) + 1 : 1;
  return { on: true, eligible, claimedToday: false, day: next, rewards, streak: next - 1 };
}

export type LoginClaim = { ok: false; error: string } | { ok: true; day: number; reward: number };

/** Claim today's login reward as a free bet. Once a Lagos day (fixed row id). */
export async function claimLoginReward(userId: string, base: number, now = Date.now()): Promise<LoginClaim> {
  if (!base) return { ok: false, error: "Daily login rewards are switched off." };
  const cal = await loginCalendar(userId, base, now);
  if (!cal.eligible) return { ok: false, error: "Make your first deposit to unlock daily login rewards." };
  if (cal.claimedToday) return { ok: false, error: "You've claimed today's reward. Come back tomorrow!" };
  const today = lagosDay(now);
  const reward = cal.rewards[cal.day - 1]!;
  const id = `lr${userId}${today.replace(/-/g, "")}`;
  try {
    await transact([
      op.create("login_rewards", id, { user_id: userId, day: today, step: cal.day, reward, created_at: nowIso() }),
      ...freeBetOps({ userId, amount: reward, minOdds: 150, days: 7, source: "promo", note: `Daily login reward, day ${cal.day}` }, `fb${id}`.slice(0, 80)),
    ]);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "You've claimed today's reward. Come back tomorrow!" };
    throw e;
  }
  return { ok: true, day: cal.day, reward };
}
