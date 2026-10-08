import { tableName } from "../appwrite.ts";
import { sql } from "../sql.ts";

/**
 * Profit and loss from real money only (demo play money lives in its own table and never counts). All amounts in kobo.
 *  - stakes: real-money bet stakes (including agents' counter bets and Virtual Football)
 *  - payouts: winnings, cash-outs and refunded stakes paid back to members
 *  - kept: stakes − payouts (gross gaming revenue)
 *  - rewards: bonuses, referral and Read & Earn rewards and Predict & Win prizes paid into Reward wallets
 *  - commission: agent commission paid
 *  - deposits / withdrawals: money members paid in, and withdrawals marked paid
 * Days are Nigeria days.
 */
export type PnlDay = { day: string; stakes: number; payouts: number; kept: number; rewards: number; commission: number; deposits: number; withdrawals: number };
export type Pnl = { days: number; daily: PnlDay[]; totals: Omit<PnlDay, "day"> & { margin: number | null; net: number; bets: number } };

const DAY = `to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD')`;

export async function profitAndLoss(days: number): Promise<Pnl> {
  const n = Math.max(1, Math.min(366, Math.round(days)));
  const since = new Date(Date.now() - n * 86_400_000).toISOString();
  const [ledger, wd, bets] = await Promise.all([
    sql<{ day: string; stakes: number; payouts: number; rewards: number; commission: number; deposits: number }>(
      `SELECT ${DAY} AS day,
         COALESCE(SUM(CASE WHEN kind IN ('bet_stake', 'agent_bet_stake', 'vbet_stake', 'crash_stake', 'jackpot_entry', 'game_stake', 'group_stake', 'insurance_fee') THEN -amount END), 0)::bigint AS stakes,
         COALESCE(SUM(CASE WHEN kind IN ('bet_win', 'bet_refund', 'bet_cashout', 'vbet_win', 'crash_win', 'jackpot_win', 'jackpot_refund', 'game_win', 'group_refund') THEN amount END), 0)::bigint AS payouts,
         COALESCE(SUM(CASE WHEN (wallet = 'reward' OR kind IN ('tipster_share', 'promo_bonus', 'tournament_prize', 'referral_games')) AND amount > 0 THEN amount END), 0)::bigint AS rewards,
         COALESCE(SUM(CASE WHEN kind = 'commission' THEN amount END), 0)::bigint AS commission,
         COALESCE(SUM(CASE WHEN kind IN ('deposit', 'crypto_deposit') AND amount > 0 THEN amount END), 0)::bigint AS deposits
       FROM ${tableName("ledger_entries")} WHERE status = 'completed' AND created_at > $1 GROUP BY 1`,
      [since],
    ),
    sql<{ day: string; withdrawals: number }>(
      `SELECT to_char(paid_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day, COALESCE(SUM(amount), 0)::bigint AS withdrawals
       FROM ${tableName("withdrawals")} WHERE status = 'paid' AND paid_at > $1 GROUP BY 1`,
      [since],
    ),
    sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("bets")} WHERE wallet = 'real' AND created_at > $1`, [since]),
  ]);

  const byDay = new Map<string, PnlDay>();
  for (let i = n - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86_400_000 + 3_600_000).toISOString().slice(0, 10);
    byDay.set(day, { day, stakes: 0, payouts: 0, kept: 0, rewards: 0, commission: 0, deposits: 0, withdrawals: 0 });
  }
  for (const r of ledger.rows) {
    const d = byDay.get(r.day);
    if (!d) continue;
    d.stakes = Number(r.stakes);
    d.payouts = Number(r.payouts);
    d.rewards = Number(r.rewards);
    d.commission = Number(r.commission);
    d.deposits = Number(r.deposits);
  }
  for (const r of wd.rows) {
    const d = byDay.get(r.day);
    if (d) d.withdrawals = Number(r.withdrawals);
  }
  const daily = [...byDay.values()].map((d) => ({ ...d, kept: d.stakes - d.payouts }));
  const sum = (k: keyof Omit<PnlDay, "day">) => daily.reduce((s, d) => s + d[k], 0);
  const stakes = sum("stakes");
  const kept = sum("kept");
  const rewards = sum("rewards");
  const commission = sum("commission");
  return {
    days: n,
    daily,
    totals: {
      stakes, payouts: sum("payouts"), kept, rewards, commission, deposits: sum("deposits"), withdrawals: sum("withdrawals"),
      margin: stakes > 0 ? kept / stakes : null,
      net: kept - rewards - commission,
      bets: Number(bets.rows[0]?.n ?? 0),
    },
  };
}
