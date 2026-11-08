/**
 * Anti-money-laundering turnover rule: money deposited must be staked (in any real-money bet or game) before it can be taken
 * out again, so the site can't be used to pass money through. Measured over the last 60 days: stakes must reach `pct`% of
 * deposits. Winnings never need staking again. 0% switches the rule off.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { tableName } from "./appwrite.ts";
import { sql } from "./sql.ts";

/** Ledger kinds that are money paid in, and money staked (stakes are negative amounts). */
// Money received from another member counts like a deposit: it must be played through before it can be withdrawn.
export const DEPOSIT_KINDS = ["deposit", "crypto_deposit", "agent_deposit", "transfer_in"];
// group_refund is a positive amount, so a refunded group share takes back what it counted as staked.
export const STAKE_KINDS = ["bet_stake", "vbet_stake", "crash_stake", "game_stake", "jackpot_entry", "group_stake", "group_refund"];
const WINDOW_DAYS = 60;

export async function turnover(userId: string, now = Date.now()): Promise<{ deposits: number; staked: number }> {
  const since = new Date(now - WINDOW_DAYS * 86_400_000).toISOString();
  // Money an admin removed (a negative adjustment, e.g. test credits taken back) can't be withdrawn, so it cancels out deposits.
  const r = await sql<{ deposits: number; staked: number }>(
    `SELECT GREATEST(COALESCE(SUM(amount) FILTER (WHERE kind = ANY($2) OR (kind = 'adjustment' AND amount < 0)), 0), 0)::bigint AS deposits,
            COALESCE(-SUM(amount) FILTER (WHERE kind = ANY($3)), 0)::bigint AS staked
     FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND created_at > $4`,
    [userId, DEPOSIT_KINDS, STAKE_KINDS, since],
  );
  return { deposits: Number(r.rows[0]?.deposits ?? 0), staked: Number(r.rows[0]?.staked ?? 0) };
}

/** Why a withdrawal must wait, or null. The owner (Super Admin) is never held: it's the site's own money. */
export async function turnoverBlock(userId: string, pct: number, now = Date.now()): Promise<string | null> {
  if (!pct) return null;
  const owner = await sql<{ role: string }>(`SELECT role FROM ${tableName("users")} WHERE id = $1`, [userId]);
  if (owner.rows[0]?.role === "super_admin") return null;
  const { deposits, staked } = await turnover(userId, now);
  const needed = Math.ceil((deposits * pct) / 100);
  if (staked >= needed) return null;
  const left = needed - staked;
  return `Deposits need to be played through before they can be withdrawn: stake ₦${Math.ceil(left / 100).toLocaleString("en-US")} more in bets or games first (you have deposited ₦${Math.round(deposits / 100).toLocaleString("en-US")} and staked ₦${Math.round(staked / 100).toLocaleString("en-US")} in the last ${WINDOW_DAYS} days). This rule stops the site being used to pass money through. Winnings never need to be played again.`;
}
