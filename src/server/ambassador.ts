/**
 * Ambassador programme: members who bring people in. Any member can join (users.ambassador) to appear on the monthly table; their
 * referral link and code are the ones they already have. Points per calendar month (Lagos):
 *  - 10 for each invited friend who passes ID verification that month;
 *  - 5 for each verified invited friend who used the site on 3 or more days that month.
 * Only verified friends count, so fake accounts earn nothing. Test accounts and disabled accounts never count.
 * After a month ends its top three ambassadors (10+ points) get the airtime prizes set in Settings, once (fixed reward ids).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { tableName, update } from "./appwrite.ts";
import { grantAirtime } from "./airtime.ts";
import { sql } from "./sql.ts";

export const VERIFIED_POINTS = 10;
export const ACTIVE_POINTS = 5;
export const MIN_PRIZE_POINTS = 10;

/** "2026-10": the Lagos month of a time, with its start/end as ISO times and as days. */
export function monthOf(t: number) {
  const lagos = new Date(t + 3_600_000);
  const y = lagos.getUTCFullYear(), m = lagos.getUTCMonth();
  const startDay = `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const next = new Date(Date.UTC(y, m + 1, 1));
  const endDay = next.toISOString().slice(0, 10);
  return { key: startDay.slice(0, 7), startDay, endDay, start: new Date(Date.parse(`${startDay}T00:00:00+01:00`)).toISOString(), end: new Date(Date.parse(`${endDay}T00:00:00+01:00`)).toISOString() };
}

export type AmbRow = { userId: string; name: string; verified: number; active: number; points: number; joined: boolean };

/** Points for every member with invited friends this month (or `month`), best first. */
export async function ambassadorTable(t = Date.now(), onlyJoined = true): Promise<AmbRow[]> {
  const m = monthOf(t);
  const T = tableName;
  const r = await sql<{ amb: string; name: string; joined: boolean | null; verified: number; active: number }>(
    `WITH friends AS (
       SELECT u.id, u.referred_by FROM ${T("users")} u
        WHERE u.referred_by IS NOT NULL AND u.referred_by <> u.id AND COALESCE(u.disabled, false) = false AND u.email NOT LIKE '%@wealthora.test'
     ), ver AS (
       SELECT user_id, MIN(COALESCE(reviewed_at, created_at)) AS at FROM ${T("kyc_submissions")} WHERE status = 'verified' GROUP BY user_id
     ), days AS (
       SELECT user_id, COUNT(*) AS n FROM ${T("user_days")} WHERE day >= $3 AND day < $4 GROUP BY user_id
     )
     SELECT f.referred_by AS amb, a.name, a.ambassador AS joined,
            COUNT(*) FILTER (WHERE v.at >= $1 AND v.at < $2)::int AS verified,
            COUNT(*) FILTER (WHERE v.user_id IS NOT NULL AND COALESCE(d.n, 0) >= 3)::int AS active
       FROM friends f JOIN ${T("users")} a ON a.id = f.referred_by
       LEFT JOIN ver v ON v.user_id = f.id LEFT JOIN days d ON d.user_id = f.id
      WHERE COALESCE(a.disabled, false) = false AND a.email NOT LIKE '%@wealthora.test'
      GROUP BY f.referred_by, a.name, a.ambassador`,
    [m.start, m.end, m.startDay, m.endDay],
  );
  const short = (full: string) => {
    const [x, y] = full.trim().split(/\s+/);
    return `${x ?? "Member"}${y ? ` ${y[0]!.toUpperCase()}.` : ""}`;
  };
  return r.rows
    .map((x) => ({ userId: x.amb, name: short(x.name), verified: Number(x.verified), active: Number(x.active), points: Number(x.verified) * VERIFIED_POINTS + Number(x.active) * ACTIVE_POINTS, joined: Boolean(x.joined) }))
    .filter((x) => x.points > 0 && (!onlyJoined || x.joined))
    .sort((a, b) => b.points - a.points || b.verified - a.verified);
}

export async function myAmbassador(userId: string, t = Date.now()) {
  const T = tableName;
  const [table, totals] = await Promise.all([
    ambassadorTable(t, false),
    sql<{ invited: number; verified: number; month: number }>(
      `SELECT COUNT(*)::int AS invited,
              COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM ${T("kyc_submissions")} k WHERE k.user_id = u.id AND k.status = 'verified'))::int AS verified,
              COUNT(*) FILTER (WHERE u.created_at >= $2)::int AS month
         FROM ${T("users")} u WHERE u.referred_by = $1 AND u.id <> $1`,
      [userId, monthOf(t).start],
    ),
  ]);
  const mine = table.find((r) => r.userId === userId) ?? null;
  const joinedRanked = table.filter((r) => r.joined);
  const rank = mine?.joined ? joinedRanked.findIndex((r) => r.userId === userId) + 1 : null;
  const x = totals.rows[0]!;
  return { points: mine?.points ?? 0, verifiedThisMonth: mine?.verified ?? 0, activeThisMonth: mine?.active ?? 0, rank, invited: Number(x.invited), verifiedAll: Number(x.verified), joinedThisMonth: Number(x.month) };
}

export async function setAmbassador(userId: string, on: boolean): Promise<void> {
  await update("users", userId, { ambassador: on });
}

/** After a month ends: airtime to its top three (10+ points), once each. Returns how many prizes were given. */
export async function payAmbassadorPrizes(prizes: number[], now = Date.now()): Promise<number> {
  if (!prizes.some((p) => p > 0)) return 0;
  const last = monthOf(Date.parse(`${monthOf(now).startDay}T00:00:00+01:00`) - 86_400_000);
  const table = (await ambassadorTable(Date.parse(last.start) + 3_600_000)).filter((r) => r.points >= MIN_PRIZE_POINTS);
  let n = 0;
  for (const [i, r] of table.slice(0, 3).entries()) {
    const amount = Math.round((prizes[i] ?? 0) * 100);
    if (amount <= 0) continue;
    if (await grantAirtime(`arM${last.key.replace("-", "")}r${i + 1}`, r.userId, amount, `Ambassador of the month: ${["1st", "2nd", "3rd"][i]} place for ${last.key} (${r.points} points)`)) n++;
  }
  return n;
}
