import "server-only";
import { getMany, tableName } from "./appwrite";
import { agentOps } from "./agentops";
import { gamesReport, promoCosts } from "./extras";
import { profitAndLoss } from "./queries/pnl";
import { sql } from "./sql";
import { makeXlsx, type Sheet } from "./xlsx";
import { gameName } from "@/lib/gamecontrols";

const PROMO_NAMES: Record<string, string> = { jackpot_win: "Games jackpots won", tournament_prize: "Tournament and sports race prizes", referral_games: "Referral games share", tipster_share: "Tipster shares", promo_bonus: "Promotion bonuses (specials)" };
const n = (kobo: number) => Math.round(kobo) / 100;
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);

/** Members ranked by real-money staked over the period (sports, virtuals and games), with what they won back and deposited. */
async function topPlayers(sinceIso: string, limit = 100) {
  const r = await sql<{ user_id: string; staked: number; returned: number; deposits: number; withdrawn: number; bets: number }>(
    `SELECT user_id,
       COALESCE(-SUM(amount) FILTER (WHERE kind IN ('bet_stake', 'vbet_stake', 'crash_stake', 'game_stake', 'jackpot_entry', 'group_stake')), 0)::bigint AS staked,
       COALESCE(SUM(amount) FILTER (WHERE kind IN ('bet_win', 'bet_cashout', 'bet_refund', 'vbet_win', 'crash_win', 'game_win', 'jackpot_win', 'group_refund')), 0)::bigint AS returned,
       COALESCE(SUM(amount) FILTER (WHERE kind IN ('deposit', 'crypto_deposit', 'agent_deposit') AND amount > 0), 0)::bigint AS deposits,
       COALESCE(-SUM(amount) FILTER (WHERE kind = 'withdrawal_hold'), 0)::bigint AS withdrawn,
       COUNT(*) FILTER (WHERE kind IN ('bet_stake', 'vbet_stake', 'crash_stake', 'game_stake', 'group_stake'))::int AS bets
     FROM ${tableName("ledger_entries")} WHERE wallet = 'funding' AND status = 'completed' AND created_at > $1
     GROUP BY user_id HAVING COALESCE(-SUM(amount) FILTER (WHERE kind IN ('bet_stake', 'vbet_stake', 'crash_stake', 'game_stake', 'jackpot_entry', 'group_stake')), 0) > 0
     ORDER BY staked DESC LIMIT ${limit}`,
    [sinceIso],
  );
  const users = await getMany<{ name: string; email: string; phone: string | null; created_at: string }>("users", r.rows.map((x) => x.user_id));
  return r.rows.map((x) => ({ ...x, user: users.get(x.user_id) }));
}

/** The business workbook for a period: summary, daily profit, deposits vs withdrawals, top players, agents, games and promotions. */
export async function businessWorkbook(days: number): Promise<{ file: Buffer; name: string }> {
  const sinceMs = Date.now() - days * 86_400_000;
  const since = new Date(sinceMs).toISOString();
  const [p, players, agents, games, promos] = await Promise.all([profitAndLoss(days), topPlayers(since), agentOps(sinceMs), gamesReport(sinceMs), promoCosts(sinceMs)]);
  const t = p.totals;
  const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
  const from = new Date(sinceMs + 3_600_000).toISOString().slice(0, 10);
  const promoTotal = promos.reduce((s, c) => s + c.amount, 0);

  const sheets: Sheet[] = [
    {
      name: "Summary",
      rows: [
        ["Wealthora Bet business report", ""],
        ["Period", `${from} to ${today} (${days} days, Nigeria time)`],
        ["Real money only (play money is never counted). Amounts in naira.", ""],
        ["", ""],
        ["Measure", "Amount (NGN)"],
        ["Stakes (bets and games)", n(t.stakes)],
        ["Paid back to players", n(t.payouts)],
        ["Gross gaming revenue (stakes - paid back)", n(t.kept)],
        ["Hold % (revenue / stakes)", t.margin === null ? 0 : Math.round(t.margin * 1000) / 10],
        ["Rewards, prizes and bonuses", n(t.rewards)],
        ["Agent commission", n(t.commission)],
        ["Net revenue", n(t.net)],
        ["Deposits received", n(t.deposits)],
        ["Withdrawals paid", n(t.withdrawals)],
        ["Net cash in (deposits - withdrawals)", n(t.deposits - t.withdrawals)],
        ["Promotions paid (jackpots, prizes, shares)", n(promoTotal)],
        ["Real-money bets placed", t.bets],
      ],
      widths: [46, 40],
    },
    {
      name: "Daily profit",
      rows: [
        ["Day", "Stakes", "Paid back", "Revenue (kept)", "Hold %", "Rewards", "Agent commission", "Net"],
        ...[...p.daily].reverse().map((d) => [d.day, n(d.stakes), n(d.payouts), n(d.kept), pct(d.kept, d.stakes), n(d.rewards), n(d.commission), n(d.kept - d.rewards - d.commission)]),
        ["TOTAL", n(t.stakes), n(t.payouts), n(t.kept), t.margin === null ? 0 : Math.round(t.margin * 1000) / 10, n(t.rewards), n(t.commission), n(t.net)],
      ],
    },
    {
      name: "Deposits vs withdrawals",
      rows: [
        ["Day", "Deposits", "Withdrawals paid", "Net cash in", "Withdrawals as % of deposits"],
        ...[...p.daily].reverse().map((d) => [d.day, n(d.deposits), n(d.withdrawals), n(d.deposits - d.withdrawals), pct(d.withdrawals, d.deposits)]),
        ["TOTAL", n(t.deposits), n(t.withdrawals), n(t.deposits - t.withdrawals), pct(t.withdrawals, t.deposits)],
      ],
    },
    {
      name: "Top players",
      rows: [
        ["Rank", "Name", "Email", "Phone", "Joined", "Bets", "Staked", "Won back", "Player net (won - staked)", "Deposited", "Withdrawn"],
        ...players.map((x, i) => [i + 1, x.user?.name ?? "", x.user?.email ?? "", x.user?.phone ?? "", x.user?.created_at.slice(0, 10) ?? "", x.bets, n(Number(x.staked)), n(Number(x.returned)), n(Number(x.returned) - Number(x.staked)), n(Number(x.deposits)), n(Number(x.withdrawn))]),
      ],
    },
    {
      name: "Agent sales",
      rows: [
        ["Agent", "Email", "Suspended", "New customers", "Customers funded", "Bets for customers", "Customer stakes", "Cash tickets sold", "Ticket stakes", "Cash taken in", "Withdrawals paid out", "Tickets paid out", "Cash paid out", "Should be holding", "Unpaid winning tickets", "Unpaid amount", "Balance now"],
        ...agents.map((a) => [a.name, a.email, a.disabled ? "yes" : "no", a.customersNew, n(a.funded), a.customerBets, n(a.customerStakes), a.ticketsSold, n(a.ticketStakes), n(a.cashIn), n(a.cashPaidOut), n(a.ticketPayouts), n(a.cashOut), n(a.drawer), a.unpaidTickets, n(a.unpaidAmount), n(a.balance)]),
      ],
    },
    {
      name: "Games",
      rows: [
        ["Game", "Plays", "Players", "Staked", "Paid", "Revenue", "Hold %"],
        ...games.map((g) => [g.game === "virtual" ? "Virtual Football" : gameName(g.game === "greyhounds" ? "dogs" : g.game), g.plays, g.players, n(g.staked), n(g.paid), n(g.staked - g.paid), pct(g.staked - g.paid, g.staked)]),
      ],
    },
    {
      name: "Promotions",
      rows: [["Promotion cost", "Amount"], ...promos.map((c) => [PROMO_NAMES[c.kind] ?? c.kind, n(c.amount)]), ["TOTAL", n(promoTotal)]],
    },
  ];
  return { file: makeXlsx(sheets), name: `wealthora-business-report-${from}-to-${today}.xlsx` };
}
