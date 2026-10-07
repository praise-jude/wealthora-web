/**
 * VIP Club: points from settled stakes (sportsbook and Virtual Football), levels, and weekly cashback on real-money net losses,
 * paid into the Reward wallet once per member per week (fixed row ids).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { newId, nowIso, op, tableName, transact, isConflict, type Op } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { levelFor, pointsFor, VIP_LEVELS, weekKey, weekStart } from "../lib/vip.ts";

/** Stakes on settled bets of one kind of money, all time (kobo). */
async function settledStakes(userId: string, mode: "real" | "demo"): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT (
       (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("bets")} WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND free_bet_id IS NULL AND status IN ('won', 'lost', 'cashed'))
     + (SELECT COALESCE(SUM(stake), 0) FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND status IN ('won', 'lost'))
     )::bigint AS n`,
    [userId, mode],
  );
  return Number(r.rows[0]?.n ?? 0);
}

/** Real-money net loss over a period: stakes on bets settled in it less what they paid back (kobo, never below 0). */
async function netLosses(from: string, to: string, userId?: string): Promise<Map<string, number>> {
  const r = await sql<{ user_id: string; n: number }>(
    `SELECT user_id, SUM(n)::bigint AS n FROM (
       SELECT user_id, stake - COALESCE(payout, 0) AS n FROM ${tableName("bets")}
        WHERE wallet = 'real' AND free_bet_id IS NULL AND status IN ('won', 'lost', 'cashed') AND settled_at >= $1 AND settled_at < $2 ${userId ? "AND user_id = $3" : ""}
       UNION ALL
       SELECT user_id, stake - COALESCE(payout, 0) FROM ${tableName("virtual_bets")}
        WHERE wallet = 'real' AND status IN ('won', 'lost') AND settled_at >= $1 AND settled_at < $2 ${userId ? "AND user_id = $3" : ""}
     ) x GROUP BY user_id HAVING SUM(n) > 0`,
    userId ? [from, to, userId] : [from, to],
  );
  return new Map(r.rows.map((x) => [x.user_id, Number(x.n)]));
}

export type VipStatus = { points: number; level: (typeof VIP_LEVELS)[number]; next: (typeof VIP_LEVELS)[number] | null; progress: number; lastWeekLoss: number; lastWeekCashback: number };

/** A member's VIP status. Points follow the money in use (demo while real-money betting is off); cashback is real money only. */
export async function vipStatus(userId: string, mode: "real" | "demo"): Promise<VipStatus> {
  const points = pointsFor(await settledStakes(userId, mode));
  const { level, next, progress } = levelFor(points);
  const thisWeek = weekStart(Date.now());
  const from = new Date(thisWeek - 7 * 86_400_000).toISOString();
  const loss = mode === "real" ? (await netLosses(from, new Date(thisWeek).toISOString(), userId)).get(userId) ?? 0 : 0;
  return { points, level, next, progress, lastWeekLoss: loss, lastWeekCashback: Math.floor((loss * level.cashbackPct) / 100) };
}

/**
 * Pay last week's cashback (Monday–Sunday, Nigeria time) to every member with a real-money net loss and a level that earns
 * cashback, into their Reward wallet. Each member can be paid once per week; running it again pays only those not yet paid.
 */
export async function payWeeklyCashback(audit?: (action: string, target: string) => Op | null): Promise<{ paid: number; total: number; week: string }> {
  const thisWeek = weekStart(Date.now());
  const start = thisWeek - 7 * 86_400_000;
  const week = weekKey(start);
  const losses = await netLosses(new Date(start).toISOString(), new Date(thisWeek).toISOString());
  let paid = 0, total = 0;
  for (const [userId, loss] of losses) {
    const { level } = levelFor(pointsFor(await settledStakes(userId, "real")));
    const amount = Math.floor((loss * level.cashbackPct) / 100);
    if (amount < 100) continue;
    const at = nowIso();
    const naira = `₦${(amount / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    try {
      await transact([
        op.create("ledger_entries", `cb${userId}${week.replace(/-/g, "")}`, {
          user_id: userId, wallet: "reward", amount, kind: "cashback", status: "completed", ref: `CB-${week}`, description: `${level.name} weekly cashback (${level.cashbackPct}%) · week of ${week}`, provider: null, created_at: at,
        }),
        op.create("notifications", newId(), { user_id: userId, title: "Weekly cashback paid", body: `As a ${level.name} member you got ${naira} cashback (${level.cashbackPct}% of last week's net losses) in your Reward wallet.`, read_at: null, created_at: at }),
      ]);
      paid++;
      total += amount;
    } catch (e) {
      if (!isConflict(e)) throw e; // Already paid this week.
    }
  }
  const a = audit?.(`paid VIP weekly cashback for the week of ${week}: ${paid} member${paid === 1 ? "" : "s"}, ₦${(total / 100).toLocaleString("en-US")}`, week);
  if (a) await transact([a]);
  return { paid, total, week };
}
