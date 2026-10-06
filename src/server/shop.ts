/**
 * Shop agents: an agent runs a counter where customers pay and collect cash.
 *
 *  - Funding a customer: the customer hands the agent cash, the agent moves the same amount from their own Funding wallet to
 *    the customer's. Both ledger rows are written in one transaction, under the same wallet lock bets and withdrawals use.
 *  - Paying a customer cash: the CUSTOMER starts it. They make a one-time code in their Wallet, which holds the amount. The
 *    agent enters the code with the customer's phone or email, the held money moves to the agent's wallet, and the agent
 *    hands over the cash. An agent can never take money out of a customer's wallet without that code.
 *  - Registering a customer: the agent opens the account at the counter and gives the customer a temporary password.
 *
 * An agent can only fund and pay customers who belong to them (joined with their link, or registered by them).
 * Plain TypeScript with explicit .ts imports so it runs inside Next.js and from Node scripts/tests.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import { first, get, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { hashPassword } from "./password.ts";
import { rgDepositBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { normalizePhone } from "../lib/phone.ts";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const DAY = 86_400_000;
export const CASH_CODE_MINUTES = 30;
const MAX_CODE_ATTEMPTS = 5;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AuditFn = (action: string, target: string) => Op | null;
export type ShopResult = { ok: true; message: string } | { ok: false; error: string };
/** Limits an admin sets (kobo). */
export type ShopLimits = { maxTransfer: number; dailyTransfer: number };

type UserRow = { email: string; name: string; phone: string | null; role: string; disabled: boolean | null; referred_by: string | null; agent: boolean | null; registered_by?: string | null; created_at: string };

const ref = (prefix: string) => `${prefix}-${randomBytes(5).toString("hex").toUpperCase()}`;

/** Find one of this agent's customers by phone number or email. Null when there is no such customer of theirs. */
export async function findCustomer(agentId: string, phoneOrEmail: string): Promise<Row<UserRow> | null> {
  const text = phoneOrEmail.trim();
  if (!text) return null;
  const phone = normalizePhone(text);
  const user = text.includes("@") ? await first<UserRow>("users", [Q.equal("email", text.toLowerCase())]) : phone ? await first<UserRow>("users", [Q.equal("phone", phone)]) : null;
  if (!user || user.$id === agentId || user.referred_by !== agentId) return null;
  return user;
}

async function agentOk(agentId: string): Promise<string | null> {
  const a = await get<UserRow>("users", agentId);
  if (!a || !a.agent) return "Only agents can do this.";
  if (a.disabled) return "This account is suspended.";
  return null;
}

/** What this agent has moved to customers in the last 24 hours (kobo). */
async function sentToday(agentId: string): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COALESCE(SUM(-amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind = 'agent_fund' AND status = 'completed' AND created_at > $2`,
    [agentId, new Date(Date.now() - DAY).toISOString()],
  );
  return Number(r.rows[0]?.n ?? 0);
}

/** Move money from the agent's Funding wallet to one of their customers (the customer paid the agent in cash). */
export async function fundCustomer(agentId: string, phoneOrEmail: string, amount: number, limits: ShopLimits, audit?: AuditFn): Promise<ShopResult> {
  const bad = await agentOk(agentId);
  if (bad) return { ok: false, error: bad };
  if (!Number.isInteger(amount) || amount < 100 * 100) return { ok: false, error: "The smallest amount is ₦100." };
  if (amount > limits.maxTransfer) return { ok: false, error: `The most you can send at once is ${naira(limits.maxTransfer)}.` };
  const customer = await findCustomer(agentId, phoneOrEmail);
  if (!customer) return { ok: false, error: "That isn't one of your customers. Check the phone number or email, or register them first." };
  if (customer.disabled) return { ok: false, error: "That customer's account is suspended." };
  // The customer's own deposit limits and breaks apply to cash paid in at a shop too.
  const blocked = await rgDepositBlock(customer.$id, amount);
  if (blocked) return { ok: false, error: `This customer can't be funded right now: they have set a deposit limit or are taking a break from betting.` };

  return withLock(`funding:${agentId}`, async (): Promise<ShopResult> => {
    const sent = await sentToday(agentId);
    if (sent + amount > limits.dailyTransfer) {
      const left = Math.max(0, limits.dailyTransfer - sent);
      return { ok: false, error: `That would take you over your limit of ${naira(limits.dailyTransfer)} in 24 hours. ${left > 0 ? `You can still send ${naira(left)}.` : "Try again later."}` };
    }
    const balance = await realBalance(agentId);
    if (balance < amount) return { ok: false, error: `Your balance is ${naira(balance)}, which is less than this amount. Top up your wallet first.` };
    const now = nowIso();
    const id = newId();
    const a = audit?.(`agent funded ${customer.email} with ${naira(amount)}`, customer.$id);
    await transact([
      op.create("ledger_entries", `af${id}`, { user_id: agentId, wallet: "funding", amount: -amount, kind: "agent_fund", status: "completed", ref: ref("AGF"), description: `Funded customer · ${customer.name}`.slice(0, 280), provider: "agent", created_at: now }),
      op.create("ledger_entries", `ad${id}`, { user_id: customer.$id, wallet: "funding", amount, kind: "agent_deposit", status: "completed", ref: ref("AGD"), description: "Cash deposit at an agent", provider: "agent", created_at: now }),
      op.create("notifications", newId(), { user_id: customer.$id, title: "Deposit received", body: `${naira(amount)} was added to your Funding wallet by your agent. If you didn't pay this in cash, contact support.`, read_at: null, created_at: now }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, message: `${naira(amount)} sent to ${customer.name}. Your balance is now ${naira(balance - amount)}.` };
  });
}

// ---------- Cash collection (customer → agent) ----------

type CashRow = { user_id: string; amount: number; code_hash: string; status: string; expires_at: string; attempts: number | null; agent_id: string | null; paid_at: string | null; created_at: string };
const hashCode = (id: string, code: string) => createHash("sha256").update(`${id}:${code.replace(/\D/g, "")}`).digest("hex");

function releaseOps(id: string, row: CashRow, status: "cancelled" | "expired", now: string): Op[] {
  return [
    op.update("agent_cashouts", id, { status }),
    // Fixed id: the held money can only ever go back once.
    op.create("ledger_entries", `acr${id}`, { user_id: row.user_id, wallet: "funding", amount: row.amount, kind: "withdrawal_release", status: "completed", ref: ref("ACR"), description: "Cash collection cancelled · money returned", provider: "agent", created_at: now }),
  ];
}

/** Return the money of any of this customer's codes that ran out of time. Safe to call as often as you like. */
export async function expireCashRequests(userId: string): Promise<void> {
  const { rows } = await list<CashRow>("agent_cashouts", [Q.equal("user_id", userId), Q.equal("status", "open"), Q.lt("expires_at", nowIso()), Q.limit(20)]);
  for (const r of rows) {
    await withLock(`cash:${r.$id}`, async () => {
      const fresh = await get<CashRow>("agent_cashouts", r.$id);
      if (fresh?.status !== "open") return;
      await transact(releaseOps(r.$id, fresh, "expired", nowIso())).catch((e) => {
        if (!isConflict(e)) throw e;
      });
    });
  }
}

/**
 * The customer asks to collect cash from their agent. The amount is held from their wallet now, and they get an 8-digit code
 * to show the agent. It lasts 30 minutes; unused, the money goes back. One open request at a time.
 * The caller checks KYC and two-step login first, exactly as for a bank withdrawal.
 */
export async function createCashRequest(userId: string, amount: number, limits: ShopLimits, audit?: AuditFn): Promise<{ ok: true; code: string; expiresAt: string } | { ok: false; error: string }> {
  if (!Number.isInteger(amount) || amount < 100 * 100) return { ok: false, error: "The smallest amount is ₦100." };
  if (amount > limits.maxTransfer) return { ok: false, error: `The most you can collect at once is ${naira(limits.maxTransfer)}.` };
  const user = await get<UserRow>("users", userId);
  const agent = user?.referred_by ? await get<UserRow>("users", user.referred_by) : null;
  if (!user || !agent?.agent || agent.disabled) return { ok: false, error: "Your account isn't linked to an agent, so cash collection isn't available. Use a bank withdrawal instead." };
  await expireCashRequests(userId);
  return withLock(`funding:${userId}`, async () => {
    if (await first("agent_cashouts", [Q.equal("user_id", userId), Q.equal("status", "open")])) return { ok: false as const, error: "You already have a cash code waiting. Use it or cancel it first." };
    if ((await realBalance(userId)) < amount) return { ok: false as const, error: "That's more than your available Funding wallet balance." };
    const id = newId();
    const code = String(randomInt(0, 100_000_000)).padStart(8, "0");
    const now = nowIso();
    const expiresAt = new Date(Date.now() + CASH_CODE_MINUTES * 60_000).toISOString();
    const a = audit?.(`made a cash collection code for ${naira(amount)}`, id);
    await transact([
      op.create("agent_cashouts", id, { user_id: userId, amount, code_hash: hashCode(id, code), status: "open", expires_at: expiresAt, attempts: 0, agent_id: null, paid_at: null, created_at: now }),
      op.create("ledger_entries", `ach${id}`, { user_id: userId, wallet: "funding", amount: -amount, kind: "agent_cash_hold", status: "completed", ref: ref("ACH"), description: "Cash collection at an agent", provider: "agent", created_at: now }),
      ...(a ? [a] : []),
    ]);
    return { ok: true as const, code, expiresAt };
  });
}

/** The customer changes their mind: the held money goes back to their wallet. */
export async function cancelCashRequest(userId: string): Promise<ShopResult> {
  const row = await first<CashRow>("agent_cashouts", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  if (!row) return { ok: false, error: "You have no cash code waiting." };
  return withLock(`cash:${row.$id}`, async (): Promise<ShopResult> => {
    const fresh = await get<CashRow>("agent_cashouts", row.$id);
    if (fresh?.status !== "open") return { ok: false, error: "That code has already been used." };
    try {
      await transact(releaseOps(row.$id, fresh, "cancelled", nowIso()));
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "That code has already been used." };
      throw e;
    }
    return { ok: true, message: `Cancelled. ${naira(fresh.amount)} is back in your Funding wallet.` };
  });
}

export type CashView = { amount: number; expiresAt: string } | null;
export async function openCashRequest(userId: string): Promise<CashView> {
  await expireCashRequests(userId);
  const row = await first<CashRow>("agent_cashouts", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  return row ? { amount: row.amount, expiresAt: row.expires_at } : null;
}

/**
 * The agent pays a customer cash: they enter the customer's phone or email and the code the customer shows them.
 * The held amount moves to the agent's wallet. Five wrong codes cancel the request and return the money to the customer.
 */
export async function redeemCashCode(agentId: string, phoneOrEmail: string, code: string, audit?: AuditFn): Promise<{ ok: true; message: string; amount: number } | { ok: false; error: string }> {
  const bad = await agentOk(agentId);
  if (bad) return { ok: false, error: bad };
  const customer = await findCustomer(agentId, phoneOrEmail);
  if (!customer) return { ok: false, error: "That isn't one of your customers. Check the phone number or email." };
  if (!/^\d{8}$/.test(code.replace(/\s/g, ""))) return { ok: false, error: "Enter the 8-digit code the customer shows you." };
  await expireCashRequests(customer.$id);
  const row = await first<CashRow>("agent_cashouts", [Q.equal("user_id", customer.$id), Q.equal("status", "open")]);
  if (!row) return { ok: false, error: "This customer has no cash code waiting. Ask them to make one in their Wallet." };
  return withLock(`cash:${row.$id}`, async () => {
    const fresh = await get<CashRow>("agent_cashouts", row.$id);
    if (fresh?.status !== "open") return { ok: false as const, error: "That code has already been used or cancelled." };
    const now = nowIso();
    if (hashCode(row.$id, code) !== fresh.code_hash) {
      const attempts = (fresh.attempts ?? 0) + 1;
      if (attempts >= MAX_CODE_ATTEMPTS) {
        await transact(releaseOps(row.$id, fresh, "cancelled", now));
        return { ok: false as const, error: "Too many wrong codes. The request was cancelled and the customer's money returned. Do not pay out." };
      }
      await transact([op.update("agent_cashouts", row.$id, { attempts })]);
      return { ok: false as const, error: `That code isn't right. Do not pay out. ${MAX_CODE_ATTEMPTS - attempts} ${MAX_CODE_ATTEMPTS - attempts === 1 ? "try" : "tries"} left.` };
    }
    const a = audit?.(`agent paid ${customer.email} ${naira(fresh.amount)} in cash`, customer.$id);
    try {
      await transact([
        op.update("agent_cashouts", row.$id, { status: "paid", agent_id: agentId, paid_at: now }),
        // Fixed id: the agent can only ever be credited once for this request.
        op.create("ledger_entries", `aci${row.$id}`, { user_id: agentId, wallet: "funding", amount: fresh.amount, kind: "agent_cash_in", status: "completed", ref: ref("ACI"), description: `Cash paid to customer · ${customer.name}`.slice(0, 280), provider: "agent", created_at: now }),
        op.create("notifications", newId(), { user_id: customer.$id, title: "Cash collected", body: `You collected ${naira(fresh.amount)} in cash from your agent. If you didn't receive it, contact support now.`, read_at: null, created_at: now }),
        ...(a ? [a] : []),
      ]);
    } catch (e) {
      if (isConflict(e)) return { ok: false as const, error: "That code has already been used or cancelled." };
      throw e;
    }
    return { ok: true as const, amount: fresh.amount, message: `Code accepted. Pay ${customer.name} ${naira(fresh.amount)} in cash now. The same amount has been added to your wallet.` };
  });
}

// ---------- Registering a customer ----------

export type NewCustomer = { name: string; phone: string; email: string };

/** Open an account for a customer at the counter. Returns a temporary password to give them (shown once). No welcome bonus is paid on these. */
export async function registerCustomer(agentId: string, c: NewCustomer, audit?: AuditFn): Promise<{ ok: true; name: string; email: string; password: string } | { ok: false; error: string }> {
  const bad = await agentOk(agentId);
  if (bad) return { ok: false, error: bad };
  const name = c.name.trim().replace(/\s+/g, " ");
  const email = c.email.trim().toLowerCase();
  const phone = normalizePhone(c.phone);
  if (name.length < 2 || name.length > 100) return { ok: false, error: "Enter the customer's full name as shown on their ID." };
  if (!EMAIL_RE.test(email) || email.length > 254) return { ok: false, error: "Enter the customer's email address." };
  if (!phone) return { ok: false, error: "Enter a valid phone number, for example 0801 234 5678." };
  const today = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("users")} WHERE registered_by = $1 AND created_at > $2`, [agentId, new Date(Date.now() - DAY).toISOString()]);
  if (Number(today.rows[0]?.n ?? 0) >= 50) return { ok: false, error: "You've registered a lot of customers today. Please continue tomorrow, or contact support." };
  if (await first("users", [Q.equal("email", email)])) return { ok: false, error: "An account with that email already exists. The customer can sign in with it." };
  if (await first("users", [Q.equal("phone", phone)])) return { ok: false, error: "That phone number is already used by another account." };

  const password = randomBytes(9).toString("base64url");
  const id = newId();
  const now = nowIso();
  const stem = name.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase().padEnd(3, "X");
  const a = audit?.(`agent registered customer ${name} (${email})`, id);
  try {
    await transact([
      op.create("users", id, {
        email, name, password_hash: hashPassword(password), role: "user", referral_code: `WEALTH-${stem}${randomBytes(3).toString("hex").toUpperCase()}`, referred_by: agentId, registered_by: agentId,
        phone, currency: "NGN", disabled: false, created_at: now,
      }),
      op.create("notifications", newId(), { user_id: id, title: "Welcome to Wealthora Bet", body: "Your agent opened this account for you. Change your password in Settings, and verify your identity so withdrawals can be paid. 18+ only. Please bet responsibly.", read_at: null, created_at: now }),
      ...(a ? [a] : []),
    ]);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "An account with that email already exists." };
    throw e;
  }
  return { ok: true, name, email, password };
}

// ---------- Reports ----------

export type CustomerRow = { id: string; name: string; phone: string | null; email: string; joinedAt: string; balance: number; registeredByMe: boolean };

/** The agent's customers with their wallet balance, newest first. */
export async function listCustomers(agentId: string, limit = 200): Promise<CustomerRow[]> {
  const { rows } = await list<UserRow>("users", [Q.equal("referred_by", agentId), Q.desc("created_at"), Q.limit(limit)]);
  if (!rows.length) return [];
  const r = await sql<{ user_id: string; n: number }>(
    `SELECT user_id, COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")}
     WHERE user_id = ANY($1) AND wallet = 'funding' AND (status = 'completed' OR (amount < 0 AND status IN ('pending', 'processing'))) GROUP BY user_id`,
    [rows.map((u) => u.$id)],
  );
  const bal = new Map(r.rows.map((x) => [x.user_id, Number(x.n)]));
  return rows.map((u) => ({ id: u.$id, name: u.name, phone: u.phone, email: u.email, joinedAt: u.created_at, balance: bal.get(u.$id) ?? 0, registeredByMe: u.registered_by === agentId }));
}

export type ShopDay = { day: string; bets: number; staked: number; won: number; funded: number; cashPaid: number };

/** Day-by-day counter activity in Nigeria time, newest first: the agent's own bets, money sent to customers and cash paid out. */
export async function shopDays(agentId: string, days = 14): Promise<ShopDay[]> {
  const since = new Date(Date.now() - days * DAY).toISOString();
  const dayOf = `to_char(created_at AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD')`;
  const [bets, ledger] = await Promise.all([
    sql<{ day: string; bets: number; staked: number }>(
      `SELECT ${dayOf} AS day, COUNT(*)::bigint AS bets, COALESCE(SUM(stake), 0)::bigint AS staked FROM ${tableName("bets")}
       WHERE (placed_by = $1 OR (user_id = $1 AND placed_by IS NULL)) AND wallet = 'real' AND free_bet_id IS NULL AND status <> 'void' AND created_at > $2 GROUP BY 1`,
      [agentId, since],
    ),
    sql<{ day: string; kind: string; n: number }>(
      `SELECT ${dayOf} AS day, kind, COALESCE(SUM(ABS(amount)), 0)::bigint AS n FROM ${tableName("ledger_entries")}
       WHERE user_id = $1 AND kind IN ('agent_fund', 'agent_cash_in', 'bet_win', 'bet_cashout') AND status = 'completed' AND created_at > $2 GROUP BY 1, 2`,
      [agentId, since],
    ),
  ]);
  const out = new Map<string, ShopDay>();
  const at = (day: string) => out.get(day) ?? out.set(day, { day, bets: 0, staked: 0, won: 0, funded: 0, cashPaid: 0 }).get(day)!;
  for (const b of bets.rows) Object.assign(at(b.day), { bets: Number(b.bets), staked: Number(b.staked) });
  for (const l of ledger.rows) {
    const d = at(l.day);
    if (l.kind === "agent_fund") d.funded += Number(l.n);
    else if (l.kind === "agent_cash_in") d.cashPaid += Number(l.n);
    else d.won += Number(l.n);
  }
  return [...out.values()].sort((a, b) => b.day.localeCompare(a.day));
}

/** Only bets at these total odds or more earn stake commission, so it can't be collected on near-certain bets. */
export const SALES_MIN_ODDS = 150;

/** Stakes on the agent's own counter bets settled in a period that count towards stake commission (kobo). */
export async function shopSales(agentId: string, from: string, to: string): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COALESCE(SUM(stake), 0)::bigint AS n FROM ${tableName("bets")}
     WHERE (placed_by = $1 OR (user_id = $1 AND placed_by IS NULL)) AND wallet = 'real' AND free_bet_id IS NULL AND status IN ('won', 'lost') AND odds >= $4 AND settled_at >= $2 AND settled_at < $3`,
    [agentId, from, to, SALES_MIN_ODDS],
  );
  return Number(r.rows[0]?.n ?? 0);
}

export type CounterBet = { id: string; ref: string; userId: string; forCustomer: boolean; stake: number; odds: number; potential: number; status: string; payout: number | null; legs: number; createdAt: string };

/** The agent's counter bets, newest first: the ones on their own account and the ones they placed for customers. */
export async function counterBets(agentId: string, limit = 60): Promise<CounterBet[]> {
  const r = await sql<{ id: string; ref: string; user_id: string; placed_by: string | null; stake: number; odds: number; potential: number; status: string; payout: number | null; legs: number; created_at: string }>(
    `SELECT id, ref, user_id, placed_by, stake, odds, potential, status, payout, legs, created_at FROM ${tableName("bets")}
     WHERE (placed_by = $1 OR (user_id = $1 AND placed_by IS NULL)) AND wallet = 'real' ORDER BY created_at DESC LIMIT ${Math.max(1, Math.min(200, limit))}`,
    [agentId],
  );
  return r.rows.map((b) => ({ id: b.id, ref: b.ref, userId: b.user_id, forCustomer: b.placed_by === agentId, stake: Number(b.stake), odds: Number(b.odds), potential: Number(b.potential), status: b.status, payout: b.payout === null ? null : Number(b.payout), legs: Number(b.legs), createdAt: b.created_at }));
}

/** All of a customer's cash collections this agent paid, newest first (for the agent's records). */
export async function cashPaidBy(agentId: string, limit = 30): Promise<{ id: string; amount: number; paidAt: string; userId: string }[]> {
  const rows = await listAll<CashRow>("agent_cashouts", [Q.equal("agent_id", agentId), Q.equal("status", "paid"), Q.desc("created_at")]);
  return rows.slice(0, limit).map((r) => ({ id: r.$id, amount: r.amount, paidAt: r.paid_at ?? r.created_at, userId: r.user_id }));
}
