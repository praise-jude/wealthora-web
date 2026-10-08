/**
 * Agents' sales and cash, for Admin → Agents → Sales & cash. Real money only. For each agent over a period:
 *  - money taken in cash: customers funded at the counter, counter bets for customers, cash tickets sold;
 *  - money paid out in cash: withdrawals collected by customers, winning cash tickets paid out;
 *  - so the cash the agent should be holding from the period (in − out), to compare with what they hand over;
 *  - and, whatever the period, winning cash tickets not paid out yet (what the agent still owes).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { tableName } from "./appwrite.ts";
import { sql } from "./sql.ts";

export type AgentOps = {
  agentId: string; name: string; email: string; disabled: boolean;
  balance: number; customersNew: number;
  funded: number; customerBets: number; customerStakes: number; ticketsSold: number; ticketStakes: number;
  cashPaidOut: number; ticketsPaidOut: number; ticketPayouts: number;
  cashIn: number; cashOut: number; drawer: number;
  unpaidTickets: number; unpaidAmount: number; lastActive: string | null;
};

export async function agentOps(sinceMs: number): Promise<AgentOps[]> {
  const T = tableName;
  const since = new Date(sinceMs).toISOString();
  const r = await sql<Record<string, string | number | boolean | null>>(
    `SELECT u.id, u.name, u.email, COALESCE(u.disabled, false) AS disabled,
       (SELECT COALESCE(SUM(amount), 0) FROM ${T("ledger_entries")} l WHERE l.user_id = u.id AND l.wallet = 'funding' AND l.status = 'completed')::bigint AS balance,
       (SELECT COUNT(*) FROM ${T("users")} c WHERE c.registered_by = u.id AND c.created_at >= $1)::int AS customers_new,
       (SELECT COALESCE(-SUM(amount), 0) FROM ${T("ledger_entries")} l WHERE l.user_id = u.id AND l.kind = 'agent_fund' AND l.created_at >= $1)::bigint AS funded,
       (SELECT COUNT(*) FROM ${T("bets")} b WHERE b.placed_by = u.id AND b.wallet = 'real' AND b.status <> 'edited' AND b.created_at >= $1)::int AS customer_bets,
       (SELECT COALESCE(SUM(stake), 0) FROM ${T("bets")} b WHERE b.placed_by = u.id AND b.wallet = 'real' AND b.status <> 'edited' AND b.created_at >= $1)::bigint AS customer_stakes,
       (SELECT COUNT(*) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.wallet = 'real' AND b.free_bet_id IS NULL AND b.created_at >= $1)::int AS tickets_sold,
       (SELECT COALESCE(SUM(stake), 0) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.wallet = 'real' AND b.free_bet_id IS NULL AND b.created_at >= $1)::bigint AS ticket_stakes,
       (SELECT COALESCE(SUM(amount), 0) FROM ${T("ledger_entries")} l WHERE l.user_id = u.id AND l.kind = 'agent_cash_in' AND l.created_at >= $1)::bigint AS cash_paid_out,
       (SELECT COUNT(*) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.cash_paid_at >= $1)::int AS tickets_paid_out,
       (SELECT COALESCE(SUM(CASE WHEN b.status = 'won' THEN COALESCE(b.payout, 0) ELSE b.stake END), 0) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.cash_paid_at >= $1)::bigint AS ticket_payouts,
       (SELECT COUNT(*) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.wallet = 'real' AND b.status IN ('won', 'void') AND b.cash_paid_at IS NULL)::int AS unpaid_tickets,
       (SELECT COALESCE(SUM(CASE WHEN b.status = 'won' THEN COALESCE(b.payout, 0) ELSE b.stake END), 0) FROM ${T("bets")} b WHERE b.user_id = u.id AND b.placed_by IS NULL AND b.wallet = 'real' AND b.status IN ('won', 'void') AND b.cash_paid_at IS NULL)::bigint AS unpaid_amount,
       (SELECT MAX(created_at) FROM ${T("ledger_entries")} l WHERE l.user_id = u.id) AS last_active
     FROM ${T("users")} u WHERE u.agent = true ORDER BY u.created_at`,
    [since],
  );
  return r.rows.map((x) => {
    const n = (k: string) => Number(x[k] ?? 0);
    const funded = n("funded"), customerStakes = n("customer_stakes"), ticketStakes = n("ticket_stakes"), cashPaidOut = n("cash_paid_out"), ticketPayouts = n("ticket_payouts");
    const cashIn = funded + customerStakes + ticketStakes, cashOut = cashPaidOut + ticketPayouts;
    return {
      agentId: String(x.id), name: String(x.name), email: String(x.email), disabled: Boolean(x.disabled),
      balance: n("balance"), customersNew: n("customers_new"),
      funded, customerBets: n("customer_bets"), customerStakes, ticketsSold: n("tickets_sold"), ticketStakes,
      cashPaidOut, ticketsPaidOut: n("tickets_paid_out"), ticketPayouts,
      cashIn, cashOut, drawer: cashIn - cashOut,
      unpaidTickets: n("unpaid_tickets"), unpaidAmount: n("unpaid_amount"), lastActive: x.last_active ? String(x.last_active) : null,
    };
  });
}
