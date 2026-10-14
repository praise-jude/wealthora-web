/**
 * Wealthora developer API: keys, plans, usage limits and the reseller (bills) approval.
 *  - A member makes API keys in Dashboard → Developer API. The full key ("wb_live_…") is shown once; only its SHA-256 hash is kept.
 *  - Tips API (scope "tips"): needs a paid plan (Starter / Pro), bought from the Funding wallet for 30 days at a time (fixed ledger
 *    id per purchase). Sales are off until an admin ticks "Sell developer API plans" in Settings (data licences checked first).
 *  - Bills API (scope "bills"): businesses buy airtime, data, TV, electricity and WAEC/JAMB PINs from their own Funding wallet.
 *    Needs an admin's approval per account (Admin → Developer API), which sets that business's per-payment and daily limits.
 *  - Products (Analytics, AI Chat, Markets, Sports): bought the same way, one subscription per product (api_subs). Each product is
 *    put on sale in Admin → Developer API (settings row "apiOnSale"); a subscriber keeps access until paid_until even if it is
 *    taken off sale.
 *  - Messaging API (scope "messaging"): approved businesses send SMS, paid per page from their wallet (apimessaging.ts).
 *  - Every call is counted per key per day and product, and refused above that product's daily calls.
 *  - Sandbox keys ("wb_test_…"): free, for trying every product before buying. Data endpoints answer as usual but only
 *    SANDBOX_CALLS a day per product (SANDBOX_AI_CALLS for AI Chat); money endpoints (bills payments, SMS) are simulated:
 *    nothing is charged, bought or sent.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash, randomBytes } from "node:crypto";
import { first, get, list, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { sql } from "./sql.ts";
import { API_PLANS, API_PRODUCTS, FREE_CALLS, planInfo, planOf, type ProductKey } from "../lib/api.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
const DAY = 86_400_000;

type KeyRow = { user_id: string; name: string; key_hash: string; prefix: string; status: string; created_at: string; last_used_at: string | null };
type AccountRow = { plan: string | null; paid_until: string | null; bills: boolean | null; bills_max: number | null; bills_daily: number | null; company: string | null; updated_at: string; messaging?: boolean | null; sms_daily?: number | null };
type SubRow = { user_id: string; product: string; plan: string; paid_until: string; updated_at: string };
export type SubView = { plan: string; paidUntil: string; active: boolean; perDay: number };
export type ApiKeyView = { id: string; name: string; prefix: string; status: string; createdAt: string; lastUsedAt: string | null; today: number };
export type ApiAccount = {
  plan: string | null; paidUntil: string | null; active: boolean; bills: boolean; billsMax: number; billsDaily: number; company: string | null; perDay: number;
  messaging: boolean; smsDaily: number; subs: Partial<Record<ProductKey, SubView>>;
};

export async function apiAccount(userId: string, now = Date.now()): Promise<ApiAccount> {
  const [a, subRows] = await Promise.all([get<AccountRow>("api_accounts", userId), listAll<SubRow>("api_subs", [Q.equal("user_id", userId), Q.limit(20)])]);
  const active = Boolean(a?.plan && a.paid_until && Date.parse(a.paid_until) > now);
  const subs: Partial<Record<ProductKey, SubView>> = {};
  for (const r of subRows) {
    const info = planInfo(r.plan);
    if (info) subs[info.product.key] = { plan: r.plan, paidUntil: r.paid_until, active: Date.parse(r.paid_until) > now, perDay: info.plan.perDay };
  }
  if (a?.plan && a.paid_until) subs.tips = { plan: a.plan, paidUntil: a.paid_until, active, perDay: planOf(a.plan)?.perDay ?? FREE_CALLS };
  return {
    plan: a?.plan ?? null, paidUntil: a?.paid_until ?? null, active, bills: Boolean(a?.bills), billsMax: a?.bills_max ?? 50_000_00, billsDaily: a?.bills_daily ?? 500_000_00,
    company: a?.company ?? null, perDay: active ? (planOf(a!.plan)?.perDay ?? FREE_CALLS) : FREE_CALLS,
    messaging: Boolean(a?.messaging), smsDaily: a?.sms_daily ?? 500, subs,
  };
}

export async function myKeys(userId: string): Promise<ApiKeyView[]> {
  const { rows } = await list<KeyRow>("api_keys", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(20)]);
  const day = new Date().toISOString().slice(0, 10);
  const use = rows.length
    ? await sql<{ key_id: string; n: number }>(`SELECT key_id, n FROM ${tableName("api_usage")} WHERE day = $1 AND key_id = ANY($2)`, [day, rows.map((r) => r.$id)])
    : { rows: [] };
  return rows.map((r) => ({ id: r.$id, name: r.name, prefix: r.prefix, status: r.status, createdAt: r.created_at, lastUsedAt: r.last_used_at, today: use.rows.filter((u) => u.key_id === r.$id).reduce((t, u) => t + Number(u.n), 0) }));
}

export const SANDBOX_CALLS = 50, SANDBOX_AI_CALLS = 10;

/** Make a key (live, or a free sandbox key with `test`). The full key is returned once and never stored. */
export async function createKey(userId: string, name: string, test = false): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  const live = (await listAll<KeyRow>("api_keys", [Q.equal("user_id", userId), Q.equal("status", "active"), Q.limit(10)])).length;
  if (live >= 5) return { ok: false, error: "You can have 5 active keys. Revoke one first." };
  const raw = `wb_${test ? "test" : "live"}_${randomBytes(24).toString("hex")}`;
  await transact([op.create("api_keys", newId(), { user_id: userId, name: name.trim().slice(0, 40) || "My key", key_hash: hash(raw), prefix: raw.slice(0, 14), status: "active", created_at: nowIso(), last_used_at: null })]);
  return { ok: true, key: raw };
}

export async function revokeKey(userId: string, id: string, asAdmin = false): Promise<boolean> {
  const k = await get<KeyRow>("api_keys", id);
  if (!k || (!asAdmin && k.user_id !== userId)) return false;
  await update("api_keys", id, { status: "revoked" });
  return true;
}

/** Buy or extend a plan for 30 days from the Funding wallet. */
export async function buyPlan(userId: string, planKey: string, salesOn: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  if (!salesOn) return { ok: false, error: "Developer API plans aren't on sale yet." };
  const plan = planOf(planKey);
  if (!plan) return { ok: false, error: "Pick a plan." };
  return withLock(`funding:${userId}`, async () => {
    const balance = await realBalance(userId);
    if (balance < plan.price) return { ok: false as const, error: `${plan.name} costs ${naira(plan.price)} for 30 days; your wallet has ${naira(balance)}.` };
    const a = await get<AccountRow>("api_accounts", userId);
    const now = Date.now();
    const from = a?.plan === plan.key && a.paid_until && Date.parse(a.paid_until) > now ? Date.parse(a.paid_until) : now;
    const until = new Date(from + 30 * DAY).toISOString();
    const id = newId();
    const at = nowIso();
    const ref = `API-${id.slice(0, 8).toUpperCase()}`;
    await transact([
      op.create("ledger_entries", `apb${id}`, { user_id: userId, wallet: "funding", amount: -plan.price, kind: "api_plan", status: "completed", ref, description: `Developer API ${plan.name} plan · 30 days`, provider: "api", created_at: at }),
      a
        ? op.update("api_accounts", userId, { plan: plan.key, paid_until: until, updated_at: at })
        : op.create("api_accounts", userId, { plan: plan.key, paid_until: until, bills: false, bills_max: null, bills_daily: null, company: null, updated_at: at }),
    ]);
    return { ok: true as const, message: `${plan.name} plan active until ${new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" })}.` };
  });
}

/** Products on sale (Admin → Developer API). "tips" is also on sale while the older "Sell developer API plans" setting is ticked. */
export async function onSaleProducts(apiSales = false): Promise<Set<ProductKey>> {
  const row = await get<{ value: string }>("settings", "apiOnSale").catch(() => null);
  const keys = new Set((row?.value ?? "").split(",").filter((k): k is ProductKey => API_PRODUCTS.some((p) => p.key === k)));
  if (apiSales) keys.add("tips");
  return keys;
}
export async function setOnSale(keys: ProductKey[]): Promise<void> {
  const value = keys.filter((k) => API_PRODUCTS.some((p) => p.key === k)).join(",");
  if (await get("settings", "apiOnSale")) await update("settings", "apiOnSale", { value, updated_at: nowIso() });
  else await transact([op.create("settings", "apiOnSale", { value, updated_by: null, updated_at: nowIso() })]);
}

/** Buy or extend any product's plan for 30 days from the Funding wallet ("starter" / "pro" stay the AI Tips plans). */
export async function buyProductPlan(userId: string, planKey: string, onSale: Set<ProductKey>): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const info = planInfo(planKey);
  if (!info) return { ok: false, error: "Pick a plan." };
  if (!onSale.has(info.product.key)) return { ok: false, error: `${info.product.name} plans aren't on sale yet.` };
  if (info.product.key === "tips") return buyPlan(userId, planKey, true);
  const { product, plan } = info;
  return withLock(`funding:${userId}`, async () => {
    const balance = await realBalance(userId);
    if (balance < plan.price) return { ok: false as const, error: `${product.name} ${plan.name} costs ${naira(plan.price)} for 30 days; your wallet has ${naira(balance)}.` };
    const subId = `${userId}:${product.key}`;
    const cur = await get<SubRow>("api_subs", subId);
    const now = Date.now();
    const from = cur?.plan === plan.key && Date.parse(cur.paid_until) > now ? Date.parse(cur.paid_until) : now;
    const until = new Date(from + 30 * DAY).toISOString();
    const id = newId();
    const at = nowIso();
    await transact([
      op.create("ledger_entries", `apb${id}`, { user_id: userId, wallet: "funding", amount: -plan.price, kind: "api_plan", status: "completed", ref: `API-${id.slice(0, 8).toUpperCase()}`, description: `Developer API · ${product.name} ${plan.name} · 30 days`, provider: "api", created_at: at }),
      cur
        ? op.update("api_subs", subId, { plan: plan.key, paid_until: until, updated_at: at })
        : op.create("api_subs", subId, { user_id: userId, product: product.key, plan: plan.key, paid_until: until, updated_at: at }),
    ]);
    return { ok: true as const, message: `${product.name} ${plan.name} active until ${new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" })}.` };
  });
}

/** Admin: switch a business's Messaging API on or off, with its daily page limit. */
export async function setMessagingAccess(userId: string, on: boolean, daily: number): Promise<void> {
  const a = await get<AccountRow>("api_accounts", userId);
  const row = { messaging: on, sms_daily: daily, updated_at: nowIso() };
  if (a) await update("api_accounts", userId, row);
  else await transact([op.create("api_accounts", userId, { plan: null, paid_until: null, bills: false, bills_max: null, bills_daily: null, company: null, ...row })]);
  await transact([op.create("notifications", newId(), { user_id: userId, title: on ? "Messaging API switched on" : "Messaging API switched off", body: on ? `Your business can now send SMS through the API, up to ${daily.toLocaleString("en-US")} pages a day, paid from your wallet.` : "SMS through the API is off for your account. Contact support for details.", read_at: null, created_at: nowIso() })]).catch(() => {});
}

/** Ask for bills (reseller) access: records the company name for the admin to review. */
export async function requestBills(userId: string, company: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const c = company.trim().replace(/\s+/g, " ").slice(0, 80);
  if (c.length < 3) return { ok: false, error: "Give your business name." };
  const a = await get<AccountRow>("api_accounts", userId);
  if (a) await update("api_accounts", userId, { company: c, updated_at: nowIso() });
  else await transact([op.create("api_accounts", userId, { plan: null, paid_until: null, bills: false, bills_max: null, bills_daily: null, company: c, updated_at: nowIso() })]);
  return { ok: true, message: "Request sent. We'll check your business and switch bills access on; you'll get a notification." };
}

/** Admin: switch a business's bills access on or off, with its limits (kobo). */
export async function setBillsAccess(userId: string, on: boolean, max: number, daily: number): Promise<boolean> {
  const a = await get<AccountRow>("api_accounts", userId);
  const row = { bills: on, bills_max: max, bills_daily: daily, updated_at: nowIso() };
  if (a) await update("api_accounts", userId, row);
  else await transact([op.create("api_accounts", userId, { plan: null, paid_until: null, company: null, ...row })]);
  await transact([op.create("notifications", newId(), { user_id: userId, title: on ? "Bills API switched on" : "Bills API switched off", body: on ? `Your business can now buy airtime and bills through the API: up to ${naira(max)} a payment and ${naira(daily)} a day, paid from your wallet.` : "Bills access through the API is off for your account. Contact support for details.", read_at: null, created_at: nowIso() })]).catch(() => {});
  return true;
}

export type ApiAuth = { ok: true; userId: string; keyId: string; account: ApiAccount; test: boolean } | { ok: false; status: number; error: string };

/** Wrong or missing keys from one address: 30 in 15 minutes and it is refused until they age out. */
const BAD_KEY_WINDOW = 15 * 60_000, BAD_KEY_MAX = 30;
export async function badKeyBlocked(ip: string): Promise<boolean> {
  const r = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("login_attempts")} WHERE email = $1 AND created_at > $2`, [`apikey:${ip}`, new Date(Date.now() - BAD_KEY_WINDOW).toISOString()]);
  return (r.rows[0]?.n ?? 0) >= BAD_KEY_MAX;
}
export async function recordBadKey(ip: string) {
  await sql(`INSERT INTO ${tableName("login_attempts")} (id, email, ip, success, created_at) VALUES ($1, $2, $3, false, now())`, [newId(), `apikey:${ip}`, ip]);
}

export type ApiScope = ProductKey | "bills" | "messaging" | "any";

/** Check an API key and count the call. A product scope needs that product's active plan; "bills" / "messaging" need approval. */
export async function authenticate(raw: string | null, scope: ApiScope): Promise<ApiAuth> {
  if (!raw || !/^wb_(live|test)_[a-f0-9]{48}$/.test(raw)) return { ok: false, status: 401, error: "Missing or malformed API key. Send it in the X-API-Key header." };
  const test = raw.startsWith("wb_test_");
  const k = await first<KeyRow>("api_keys", [Q.equal("key_hash", hash(raw))]);
  if (!k || k.status !== "active") return { ok: false, status: 401, error: "This API key isn't valid (revoked or unknown)." };
  const account = await apiAccount(k.user_id);
  if (!test && scope === "tips" && !account.active) return { ok: false, status: 402, error: "Tips endpoints need an active plan. Buy one in Dashboard → Developer API." };
  if (!test && scope === "bills" && !account.bills) return { ok: false, status: 403, error: "Bills access isn't approved for this account yet. Request it in Dashboard → Developer API." };
  if (!test && scope === "messaging" && !account.messaging) return { ok: false, status: 403, error: "Messaging access isn't approved for this account yet. Request it in Dashboard → Developer API." };
  const product = API_PRODUCTS.find((p) => p.key === scope && p.key !== "tips");
  if (!test && product && !account.subs[product.key]?.active) return { ok: false, status: 402, error: `${product.name} endpoints need an active ${product.name} plan. Buy one in Dashboard → Developer API.` };
  const perDay = test ? (scope === "ai" ? SANDBOX_AI_CALLS : SANDBOX_CALLS) : product ? account.subs[product.key]!.perDay : account.perDay;
  const bucket = `${product ? product.key : ""}${test ? (product ? "" : String(scope)) : ""}`;
  const day = new Date().toISOString().slice(0, 10);
  const r = await sql<{ n: number }>(
    `INSERT INTO ${tableName("api_usage")} (id, key_id, user_id, day, n, updated_at) VALUES ($1, $2, $3, $4, 1, now())
     ON CONFLICT (id) DO UPDATE SET n = ${tableName("api_usage")}.n + 1, updated_at = now() RETURNING n`,
    [`au${k.$id}${day.replace(/-/g, "")}${bucket}`.slice(0, 80), k.$id, k.user_id, day],
  );
  if (Number(r.rows[0]?.n ?? 0) > perDay) return { ok: false, status: 429, error: `Daily limit of ${perDay.toLocaleString("en-US")} calls reached. It resets at midnight UTC.` };
  if (!k.last_used_at || Date.now() - Date.parse(k.last_used_at) > 60_000) await update("api_keys", k.$id, { last_used_at: nowIso() }).catch(() => {});
  return { ok: true, userId: k.user_id, keyId: k.$id, account, test };
}

export type ApiCustomer = { userId: string; name: string; email: string; plan: string | null; paidUntil: string | null; bills: boolean; company: string | null; keys: number; callsToday: number; calls30: number; billsMax: number; billsDaily: number; messaging: boolean; smsDaily: number; subs: string[] };

/** Admin overview: every API account with usage and money in. */
export async function apiCustomers(): Promise<{ customers: ApiCustomer[]; revenue30: number; revenueAll: number; plans: typeof API_PLANS }> {
  const T = tableName;
  const rows = await sql<ApiCustomer & { paid_until: string | null; bills_max: number | null; bills_daily: number | null; sms_daily: number | null }>(
    `SELECT u.id AS "userId", u.name, u.email, a.plan, a.paid_until, COALESCE(a.bills, false) AS bills, a.company, a.bills_max, a.bills_daily, COALESCE(a.messaging, false) AS messaging, a.sms_daily,
            ARRAY(SELECT s.product FROM ${T("api_subs")} s WHERE s.user_id = u.id AND s.paid_until > now()) AS subs,
            (SELECT COUNT(*) FROM ${T("api_keys")} k WHERE k.user_id = u.id AND k.status = 'active')::int AS keys,
            COALESCE((SELECT SUM(n) FROM ${T("api_usage")} g WHERE g.user_id = u.id AND g.day = to_char(now(), 'YYYY-MM-DD')), 0)::int AS "callsToday",
            COALESCE((SELECT SUM(n) FROM ${T("api_usage")} g WHERE g.user_id = u.id AND g.day >= to_char(now() - interval '30 days', 'YYYY-MM-DD')), 0)::int AS calls30
       FROM ${T("users")} u LEFT JOIN ${T("api_accounts")} a ON a.id = u.id
      WHERE a.id IS NOT NULL OR EXISTS (SELECT 1 FROM ${T("api_keys")} k WHERE k.user_id = u.id) OR EXISTS (SELECT 1 FROM ${T("api_subs")} s WHERE s.user_id = u.id)
      ORDER BY a.updated_at DESC NULLS LAST LIMIT 200`,
  );
  const rev = await sql<{ d30: number; all: number }>(
    `SELECT COALESCE(-SUM(amount) FILTER (WHERE created_at > $1), 0)::bigint AS d30, COALESCE(-SUM(amount), 0)::bigint AS all FROM ${T("ledger_entries")} WHERE kind = 'api_plan' AND status = 'completed'`,
    [new Date(Date.now() - 30 * DAY).toISOString()],
  );
  return {
    customers: rows.rows.map((r) => ({ ...r, paidUntil: r.paid_until, billsMax: r.bills_max ?? 50_000_00, billsDaily: r.bills_daily ?? 500_000_00, smsDaily: r.sms_daily ?? 500, subs: r.subs ?? [] })),
    revenue30: Number(rev.rows[0]?.d30 ?? 0), revenueAll: Number(rev.rows[0]?.all ?? 0), plans: API_PLANS,
  };
}
