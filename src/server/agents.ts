/**
 * Agents (affiliates): members who earn a share of the net revenue from the people they referred.
 * Net revenue for a month = real-money stakes less everything paid back, on bets settled in that month. Free bets count
 * as a cost (nothing staked, winnings paid). A month that ends in a loss for the house pays no commission and nothing is
 * carried over. Each month can be paid once: the payout row id is derived from the agent and the month.
 *
 * Plain TypeScript with explicit .ts imports so it runs inside Next.js and from Node scripts/tests.
 */
import { get, isConflict, listAll, newId, nowIso, op, Q, tableName, transact, type Op } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { shopSales } from "./shop.ts";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** Highest stake commission on counter bets: 5%. Keep it below your margin on the odds, or agents profit from betting against themselves. */
export const MAX_SALES_BPS = 500;
/** Highest share an agent can be given: 50%. */
export const MAX_AGENT_BPS = 5000;

/** "2026-10" for a date, in Nigeria time (UTC+1, no daylight saving). */
export const periodOf = (d: Date = new Date()) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 7);
/** "2026-10-06" for a date, in Nigeria time. */
export const dayOf = (d: Date = new Date()) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
export function previousPeriod(period: string = periodOf()): string {
  const [y, m] = period.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
function bounds(period: string): [string, string] {
  const [y, m] = period.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return [new Date(`${period}-01T00:00:00+01:00`).toISOString(), new Date(`${next}-01T00:00:00+01:00`).toISOString()];
}
export const periodLabel = (period: string) => new Date(`${period}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export type AgentMonth = {
  period: string; players: number; active: number; staked: number; paidOut: number; net: number; bps: number;
  /** Share of net revenue from the agent's members. */
  commission: number;
  /** Stakes on the agent's own counter bets that count, the rate on them, and what that comes to. */
  shopStaked: number; salesBps: number; salesCommission: number;
  /** commission + salesCommission. */
  total: number;
  paid: boolean;
};

/** One agent's numbers for one month (kobo). */
export async function agentMonth(agentId: string, period: string, bps: number, salesBps = 0): Promise<AgentMonth> {
  const players = await listAll<{ referred_by: string }>("users", [Q.equal("referred_by", agentId), Q.select(["referred_by"])]);
  const ids = players.map((p) => p.$id);
  const [from, to] = bounds(period);
  let staked = 0;
  let paidOut = 0;
  let active = 0;
  if (ids.length) {
    const r = await sql<{ staked: number; paid: number; active: number }>(
      `SELECT COALESCE(SUM(CASE WHEN free_bet_id IS NULL THEN stake ELSE 0 END), 0)::bigint AS staked, COALESCE(SUM(COALESCE(payout, 0)), 0)::bigint AS paid, COUNT(DISTINCT user_id)::bigint AS active
       FROM ${tableName("bets")} WHERE user_id = ANY($1) AND wallet = 'real' AND status IN ('won', 'lost', 'cashed') AND settled_at >= $2 AND settled_at < $3`,
      [ids, from, to],
    );
    staked = Number(r.rows[0]?.staked ?? 0);
    paidOut = Number(r.rows[0]?.paid ?? 0);
    active = Number(r.rows[0]?.active ?? 0);
  }
  const net = staked - paidOut;
  const paid = Boolean(await get("agent_payouts", payoutId(agentId, period)));
  const commission = net > 0 ? Math.floor((net * bps) / 10_000) : 0;
  const shopStaked = salesBps > 0 ? await shopSales(agentId, from, to) : 0;
  const salesCommission = Math.floor((shopStaked * salesBps) / 10_000);
  return { period, players: ids.length, active, staked, paidOut, net, bps, commission, shopStaked, salesBps, salesCommission, total: commission + salesCommission, paid };
}

export const payoutId = (agentId: string, period: string) => `ac${agentId}${period.replace("-", "")}`;

export type PayResult = { ok: true; message: string } | { ok: false; error: string };

/** Pay an agent's commission for a month that has ended, into their Funding wallet. Once per agent per month. */
export async function payAgent(agentId: string, period: string, paidBy: string | null, audit?: (action: string, target: string) => Op | null): Promise<PayResult> {
  if (!PERIOD_RE.test(period)) return { ok: false, error: "Choose a month." };
  if (period >= periodOf()) return { ok: false, error: "That month hasn't ended yet. Commission is paid after the month closes." };
  const agent = await get<{ name: string; agent: boolean | null; agent_bps: number | null; agent_sales_bps: number | null; disabled: boolean | null }>("users", agentId);
  if (!agent || !agent.agent) return { ok: false, error: "That member isn't an agent." };
  if (agent.disabled) return { ok: false, error: "This account is suspended." };
  const m = await agentMonth(agentId, period, agent.agent_bps ?? 0, agent.agent_sales_bps ?? 0);
  if (m.paid) return { ok: false, error: `${periodLabel(period)} has already been paid.` };
  if (m.total <= 0) return { ok: false, error: `There is no commission to pay for ${periodLabel(period)}.` };
  const id = payoutId(agentId, period);
  const now = nowIso();
  const a = audit?.(`paid agent commission ${naira(m.total)} to ${agent.name} for ${periodLabel(period)} (${m.bps / 100}% of net ${naira(m.net)}${m.salesCommission ? ` + ${m.salesBps / 100}% of counter stakes ${naira(m.shopStaked)}` : ""})`, agentId);
  try {
    await transact([
      op.create("agent_payouts", id, { agent_id: agentId, period, players: m.players, staked: m.staked, paid_out: m.paidOut, net: m.net, bps: m.bps, amount: m.total, paid_by: paidBy, created_at: now, shop_staked: m.shopStaked, sales_bps: m.salesBps, sales_amount: m.salesCommission }),
      op.create("ledger_entries", `l${id}`, {
        user_id: agentId, wallet: "funding", amount: m.total, kind: "commission", status: "completed", ref: `COM-${agentId.slice(0, 12).toUpperCase()}-${period.replace("-", "")}`,
        description: `Agent commission · ${periodLabel(period)}`, provider: null, created_at: now,
      }),
      op.create("notifications", newId(), { user_id: agentId, title: "Commission paid", body: `${naira(m.total)} was added to your Funding wallet for ${periodLabel(period)}.`, read_at: null, created_at: now }),
      ...(a ? [a] : []),
    ]);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: `${periodLabel(period)} has already been paid.` };
    throw e;
  }
  return { ok: true, message: `Paid ${naira(m.total)} to ${agent.name} for ${periodLabel(period)}.` };
}

export type AgentPlayer = { id: string; name: string; joinedAt: string; bets: number; staked: number; paidOut: number; net: number };

/** The members an agent referred, with what each one's settled real-money bets came to in the month (kobo). Newest first. */
export async function agentPlayers(agentId: string, period: string): Promise<AgentPlayer[]> {
  const players = await listAll<{ name: string; created_at: string }>("users", [Q.equal("referred_by", agentId), Q.desc("created_at"), Q.select(["name", "created_at"])]);
  if (!players.length) return [];
  const [from, to] = bounds(period);
  const r = await sql<{ user_id: string; bets: number; staked: number; paid: number }>(
    `SELECT user_id, COUNT(*)::bigint AS bets, COALESCE(SUM(CASE WHEN free_bet_id IS NULL THEN stake ELSE 0 END), 0)::bigint AS staked, COALESCE(SUM(COALESCE(payout, 0)), 0)::bigint AS paid
     FROM ${tableName("bets")} WHERE user_id = ANY($1) AND wallet = 'real' AND status IN ('won', 'lost', 'cashed') AND settled_at >= $2 AND settled_at < $3 GROUP BY user_id`,
    [players.map((p) => p.$id), from, to],
  );
  const by = new Map(r.rows.map((x) => [x.user_id, x]));
  return players.map((p) => {
    const x = by.get(p.$id);
    const staked = Number(x?.staked ?? 0);
    const paidOut = Number(x?.paid ?? 0);
    return { id: p.$id, name: p.name, joinedAt: p.created_at, bets: Number(x?.bets ?? 0), staked, paidOut, net: staked - paidOut };
  });
}

export type AgentRank = { agentId: string; name: string; fullName: string; customers: number; newCustomers: number; sales: number };

/**
 * Agents ranked for a month by sales: the stakes on bets by the customers they brought in plus bets they placed at their counter,
 * each bet counted once (a counter bet counts for the agent who placed it). Ties go to more new customers that month.
 * `mode` follows the site: real money when it is switched on, otherwise demo bets, so agents can compete from day one.
 */
export async function agentLeaderboard(period: string, mode: "real" | "demo"): Promise<AgentRank[]> {
  const agents = await listAll<{ name: string; disabled: boolean | null }>("users", [Q.equal("agent", true), Q.select(["name", "disabled"])]);
  const ids = agents.filter((a) => !a.disabled).map((a) => a.$id);
  if (!ids.length) return [];
  const [from, to] = bounds(period);
  const [customers, sales] = await Promise.all([
    sql<{ agent: string; total: number; fresh: number }>(
      `SELECT referred_by AS agent, COUNT(*)::bigint AS total, COUNT(*) FILTER (WHERE created_at >= $2 AND created_at < $3)::bigint AS fresh
       FROM ${tableName("users")} WHERE referred_by = ANY($1) GROUP BY referred_by`,
      [ids, from, to],
    ),
    sql<{ agent: string; staked: number }>(
      `SELECT x.agent, COALESCE(SUM(x.stake), 0)::bigint AS staked FROM (
         SELECT CASE WHEN b.placed_by = ANY($1) THEN b.placed_by ELSE u.referred_by END AS agent, b.stake
         FROM ${tableName("bets")} b JOIN ${tableName("users")} u ON u.id = b.user_id
         WHERE COALESCE(b.wallet, 'demo') = $4 AND b.free_bet_id IS NULL AND b.created_at >= $2 AND b.created_at < $3
       ) x WHERE x.agent = ANY($1) GROUP BY x.agent`,
      [ids, from, to, mode],
    ),
  ]);
  const c = new Map(customers.rows.map((r) => [r.agent, r]));
  const s = new Map(sales.rows.map((r) => [r.agent, Number(r.staked)]));
  const names = new Map(agents.map((a) => [a.$id, a.name]));
  return ids
    .map((id) => {
      const full = names.get(id) ?? "Agent";
      const parts = full.trim().split(/\s+/);
      return {
        agentId: id, fullName: full, name: parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!,
        customers: Number(c.get(id)?.total ?? 0), newCustomers: Number(c.get(id)?.fresh ?? 0), sales: s.get(id) ?? 0,
      };
    })
    .sort((a, b) => b.sales - a.sales || b.newCustomers - a.newCustomers || a.name.localeCompare(b.name));
}
