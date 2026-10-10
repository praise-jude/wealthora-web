/**
 * AI Tips Pro: a paid plan on top of the free AI Tips. Pro members see PRO_TIPS_PER_DAY extra tips a day (aitips.ts), the Pro
 * accumulator, and get the invite link to the private Pro Telegram channel (the bot posts the Pro tips there each morning,
 * tipsposter.ts). Prices are set in Admin → Settings → Business; 0 = that plan isn't sold.
 *
 * Paid from the Funding wallet under the wallet lock (ledger tpr<id>, kind tips_pro), like the developer API plans. Buying again
 * while Pro adds the days on to the current end date. Tips are predictions: the plan sells information, never a promised win.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, newId, nowIso, op, tableName, transact, withLock } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { sql } from "./sql.ts";

const DAY = 86_400_000;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
export const PRO_PLANS = { week: { days: 7, name: "7 days" }, month: { days: 30, name: "30 days" } } as const;
export type ProPlan = keyof typeof PRO_PLANS;
type ProRow = { until: string; plan: string; updated_at: string };

/** When the member's Pro ends (ISO), or null when they don't have it now. */
export async function proUntil(userId: string, now = Date.now()): Promise<string | null> {
  const r = await get<ProRow>("tips_pro", userId);
  return r && Date.parse(r.until) > now ? r.until : null;
}

/** Buy Pro. `prices` in kobo (0 = not sold). */
export async function buyPro(userId: string, plan: string, prices: Record<ProPlan, number>, now = Date.now()): Promise<{ ok: true; message: string; until: string } | { ok: false; error: string }> {
  if (plan !== "week" && plan !== "month") return { ok: false, error: "Pick a plan." };
  const price = prices[plan];
  if (!(price > 0)) return { ok: false, error: "That plan isn't on sale right now." };
  const p = PRO_PLANS[plan];
  return withLock(`funding:${userId}`, async () => {
    const balance = await realBalance(userId);
    if (balance < price) return { ok: false as const, error: `Pro for ${p.name} costs ${naira(price)}; your wallet has ${naira(balance)}. Add money to your wallet first.` };
    const row = await get<ProRow>("tips_pro", userId);
    const from = row && Date.parse(row.until) > now ? Date.parse(row.until) : now;
    const until = new Date(from + p.days * DAY).toISOString();
    const id = newId();
    const at = nowIso();
    await transact([
      op.create("ledger_entries", `tpr${id}`, { user_id: userId, wallet: "funding", amount: -price, kind: "tips_pro", status: "completed", ref: `PRO-${id.slice(0, 8).toUpperCase()}`, description: `AI Tips Pro · ${p.name}`, provider: "wealthora", created_at: at }),
      row ? op.update("tips_pro", userId, { until, plan, updated_at: at }) : op.create("tips_pro", userId, { until, plan, updated_at: at }),
    ]);
    const end = new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });
    return { ok: true as const, message: `You're Pro until ${end}. Your extra tips are on the AI Tips page.`, until };
  });
}

/** For Admin: Pro members now, and Pro income over 30 days and all time (kobo). */
export async function proStats(now = Date.now()) {
  const [m, r] = await Promise.all([
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("tips_pro")} WHERE until > $1`, [new Date(now).toISOString()]),
    sql<{ d30: number; all: number }>(
      `SELECT COALESCE(-SUM(amount) FILTER (WHERE created_at > $1), 0)::bigint AS d30, COALESCE(-SUM(amount), 0)::bigint AS all FROM ${tableName("ledger_entries")} WHERE kind = 'tips_pro' AND status = 'completed'`,
      [new Date(now - 30 * DAY).toISOString()],
    ),
  ]);
  return { members: m.rows[0]?.n ?? 0, income30: Number(r.rows[0]?.d30 ?? 0), incomeAll: Number(r.rows[0]?.all ?? 0) };
}
