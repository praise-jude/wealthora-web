/**
 * My betting report: a member's real-money week at a glance, from the ledger, so every product counts (sports, specials, duels,
 * Fantasy 5, virtuals, crash games, casino, draws and jackpots). Weeks start Monday 00:00 Lagos (as the VIP week). Each Monday
 * members who played last week get a short summary in their notifications (one per member per week: fixed row id).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, isConflict, nowIso, op, tableName, transact } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { STAKE_KINDS } from "./turnover.ts";
import { weekKey, weekStart } from "../lib/vip.ts";

const RETURN_KINDS = ["bet_win", "bet_refund", "bet_cashout", "vbet_win", "crash_win", "game_win", "jackpot_win", "jackpot_refund", "group_refund"];
const WEEK = 7 * 86_400_000;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** Which product a ledger row belongs to. */
const PRODUCT = `CASE
  WHEN provider IN ('specials', 'duels', 'fantasy') THEN provider
  WHEN kind IN ('vbet_stake', 'vbet_win') THEN 'virtual'
  WHEN kind IN ('crash_stake', 'crash_win') THEN 'crash'
  WHEN kind IN ('game_stake', 'game_win') THEN 'casino'
  WHEN kind IN ('jackpot_entry', 'jackpot_win', 'jackpot_refund') THEN 'jackpot'
  WHEN kind IN ('group_stake', 'group_refund') THEN 'group'
  ELSE 'sports' END`;
export const PRODUCT_NAMES: Record<string, string> = {
  sports: "Sports", specials: "Specials", duels: "Duels", fantasy: "Fantasy 5", virtual: "Virtual sports", crash: "Rocket, Jet & Danfo", casino: "Casino & games",
  jackpot: "Jackpots", group: "Group tickets",
};

export type WeekReport = {
  from: string; to: string; staked: number; returned: number; net: number; plays: number; days: number; bestWin: number; deposits: number; withdrawn: number;
  products: { key: string; name: string; staked: number; returned: number }[];
};

export async function weekReport(userId: string, startMs: number): Promise<WeekReport> {
  const from = new Date(startMs).toISOString(), to = new Date(startMs + WEEK).toISOString();
  const [rows, totals] = await Promise.all([
    sql<{ product: string; staked: number; returned: number }>(
      `SELECT ${PRODUCT} AS product,
              COALESCE(-SUM(amount) FILTER (WHERE kind = ANY($4) AND amount < 0), 0)::bigint AS staked,
              COALESCE(SUM(amount) FILTER (WHERE kind = ANY($5) AND amount > 0), 0)::bigint AS returned
       FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND created_at >= $2 AND created_at < $3
       GROUP BY 1`,
      [userId, from, to, STAKE_KINDS, RETURN_KINDS],
    ),
    sql<{ plays: number; days: number; best: number; deposits: number; withdrawn: number }>(
      `SELECT COUNT(*) FILTER (WHERE kind = ANY($4) AND amount < 0)::int AS plays,
              COUNT(DISTINCT substr((created_at + interval '1 hour')::text, 1, 10)) FILTER (WHERE kind = ANY($4) AND amount < 0)::int AS days,
              COALESCE(MAX(amount) FILTER (WHERE kind = ANY($5) AND kind NOT IN ('bet_refund', 'jackpot_refund', 'group_refund')), 0)::bigint AS best,
              COALESCE(SUM(amount) FILTER (WHERE kind IN ('deposit', 'crypto_deposit', 'agent_deposit')), 0)::bigint AS deposits,
              COALESCE(-SUM(amount) FILTER (WHERE kind = 'withdrawal_hold'), 0)::bigint AS withdrawn
       FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND created_at >= $2 AND created_at < $3`,
      [userId, from, to, STAKE_KINDS, RETURN_KINDS],
    ),
  ]);
  const products = rows.rows
    .map((r) => ({ key: r.product, name: PRODUCT_NAMES[r.product] ?? r.product, staked: Number(r.staked), returned: Number(r.returned) }))
    .filter((p) => p.staked || p.returned)
    .sort((a, b) => b.staked - a.staked);
  const staked = products.reduce((s, p) => s + p.staked, 0), returned = products.reduce((s, p) => s + p.returned, 0);
  const t = totals.rows[0]!;
  return {
    from, to, staked, returned, net: returned - staked, plays: Number(t.plays), days: Number(t.days), bestWin: Number(t.best),
    deposits: Number(t.deposits), withdrawn: Number(t.withdrawn), products,
  };
}

/** This week so far and last week. */
export async function myReports(userId: string, now = Date.now()) {
  const start = weekStart(now);
  const [thisWeek, lastWeek] = await Promise.all([weekReport(userId, start), weekReport(userId, start - WEEK)]);
  return { thisWeek, lastWeek };
}

/** Monday summaries for last week, once per week. Returns how many members were sent one. */
export async function sendWeeklyReports(now = Date.now()): Promise<number> {
  const start = weekStart(now) - WEEK;
  const key = `betReportRun${weekKey(start).replace(/-/g, "")}`;
  if (await get("settings", key)) return 0;
  try {
    await transact([op.create("settings", key, { value: "running", updated_by: null, updated_at: nowIso() })]);
  } catch (e) {
    if (isConflict(e)) return 0;
    throw e;
  }
  const players = await sql<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM ${tableName("ledger_entries")} WHERE wallet = 'funding' AND status = 'completed' AND kind = ANY($1) AND amount < 0 AND created_at >= $2 AND created_at < $3 LIMIT 20000`,
    [STAKE_KINDS, new Date(start).toISOString(), new Date(start + WEEK).toISOString()],
  );
  let sent = 0;
  for (const { user_id } of players.rows) {
    const r = await weekReport(user_id, start);
    if (!r.plays) continue;
    const top = r.products[0];
    const body = `${r.plays} play${r.plays === 1 ? "" : "s"} on ${r.days} day${r.days === 1 ? "" : "s"}, ${naira(r.staked)} staked, ${naira(r.returned)} back: ${r.net >= 0 ? `up ${naira(r.net)}` : `down ${naira(-r.net)}`}.${r.bestWin ? ` Best win ${naira(r.bestWin)}.` : ""}${top ? ` Most played: ${top.name}.` : ""} See My stats for the full report.`;
    try {
      await transact([op.create("notifications", `wr${user_id}${weekKey(start).replace(/-/g, "")}`.slice(0, 80), { user_id, title: "Your week on Wealthora", body: body.slice(0, 500), read_at: null, created_at: nowIso() })]);
      sent++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return sent;
}
