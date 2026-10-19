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
import { create, get, newId, nowIso, op, tableName, transact, update, withLock } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { sql } from "./sql.ts";

const DAY = 86_400_000;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
export const PRO_PLANS = { week: { days: 7, name: "7 days" }, month: { days: 30, name: "30 days" }, quarter: { days: 90, name: "90 days" } } as const;
const isPlan = (p: string): p is ProPlan => p in PRO_PLANS;
export type ProPlan = keyof typeof PRO_PLANS;
type ProRow = { until: string; plan: string; updated_at: string; auto_renew?: boolean | null };

/** When the member's Pro ends (ISO), or null when they don't have it now. */
export async function proUntil(userId: string, now = Date.now()): Promise<string | null> {
  const r = await get<ProRow>("tips_pro", userId);
  return r && Date.parse(r.until) > now ? r.until : null;
}

/** Buy Pro. `prices` in kobo (0 = not sold). */
export async function buyPro(userId: string, plan: string, prices: Record<ProPlan, number>, now = Date.now(), renewalOf?: string): Promise<{ ok: true; message: string; until: string } | { ok: false; error: string }> {
  if (!isPlan(plan)) return { ok: false, error: "Pick a plan." };
  const price = prices[plan];
  if (!(price > 0)) return { ok: false, error: "That plan isn't on sale right now." };
  const p = PRO_PLANS[plan];
  return withLock(`funding:${userId}`, async () => {
    const balance = await realBalance(userId);
    if (balance < price) return { ok: false as const, error: `Pro for ${p.name} costs ${naira(price)}; your wallet has ${naira(balance)}. Add money to your wallet first.` };
    const row = await get<ProRow>("tips_pro", userId);
    const from = row && Date.parse(row.until) > now ? Date.parse(row.until) : now;
    const until = new Date(from + p.days * DAY).toISOString();
    // A renewal has a fixed id per Pro period, so two housekeeping runs can never charge the same renewal twice.
    if (renewalOf && (!row || Date.parse(row.until) !== Date.parse(renewalOf))) return { ok: false as const, error: "Already renewed." };
    const period = renewalOf ? renewalOf.slice(0, 10).replace(/-/g, "") : "";
    const id = renewalOf ? `ar${userId}${period}` : newId();
    const ref = renewalOf ? `PRO-R-${userId.slice(0, 12).toUpperCase()}-${period}` : `PRO-${id.slice(0, 8).toUpperCase()}`;
    const at = nowIso();
    await transact([
      op.create("ledger_entries", `tpr${id}`, { user_id: userId, wallet: "funding", amount: -price, kind: "tips_pro", status: "completed", ref, description: `AI Tips Pro · ${p.name}${renewalOf ? " (auto-renewal)" : ""}`, provider: "wealthora", created_at: at }),
      row ? op.update("tips_pro", userId, { until, plan, updated_at: at }) : op.create("tips_pro", userId, { until, plan, updated_at: at }),
    ]);
    const end = new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });
    return { ok: true as const, message: `You're Pro until ${end}. Your extra tips are on the AI Tips page.`, until };
  });
}

/** Turn automatic renewal on or off (only for a member who has, or has had, Pro). */
export async function setAutoRenew(userId: string, on: boolean): Promise<boolean> {
  if (!(await get<ProRow>("tips_pro", userId))) return false;
  await update("tips_pro", userId, { auto_renew: on, updated_at: nowIso() });
  return true;
}

/** Whether the member has auto-renew switched on, and the plan a renewal would buy. */
export async function renewalInfo(userId: string): Promise<{ on: boolean; plan: ProPlan }> {
  const r = await get<ProRow>("tips_pro", userId);
  return { on: Boolean(r?.auto_renew), plan: r?.plan && isPlan(r.plan) ? r.plan : "month" };
}

/**
 * Auto-renewal, run by the housekeeping: members who switched it on are charged for the same plan again from their Funding wallet
 * in the 12 hours before their Pro ends (or up to a day after, if runs were missed), and the new days follow on. Each renewal has
 * a fixed ledger id per Pro period, so it can never be charged twice. If the wallet is short the member is told once and Pro
 * simply ends; nobody is charged more than a day after the end. Returns how many were renewed.
 */
export async function renewDuePro(prices: Record<ProPlan, number>, now = Date.now()): Promise<number> {
  const due = await sql<{ id: string; until: string; plan: string }>(
    `SELECT id, until, plan FROM ${tableName("tips_pro")} WHERE auto_renew IS TRUE AND until > $1 AND until < $2 ORDER BY until LIMIT 200`,
    [new Date(now - DAY).toISOString(), new Date(now + 12 * 3_600_000).toISOString()],
  );
  let renewed = 0;
  for (const r of due.rows) {
    const until = new Date(r.until).toISOString();
    const plan: ProPlan = isPlan(r.plan) ? r.plan : "month";
    const res = await buyPro(r.id, plan, prices, now, until).catch(() => null);
    const period = until.slice(0, 10).replace(/-/g, "");
    if (res?.ok) {
      renewed++;
      const end = new Date(res.until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long" });
      await create("notifications", `prr${r.id}${period}`, { user_id: r.id, title: "AI Tips Pro renewed", body: `Your Pro was renewed for ${PRO_PLANS[plan].name} (${naira(prices[plan])}) and now runs until ${end}. You can switch auto-renew off on the AI Tips Pro page.`, read_at: null, created_at: nowIso() }).catch(() => {});
    } else if (res && !res.ok && res.error !== "Already renewed.") {
      // One notice per period (fixed id), however many runs try.
      await create("notifications", `prf${r.id}${period}`, { user_id: r.id, title: "AI Tips Pro couldn't renew", body: `${res.error} Your Pro ends when the current period runs out unless you renew.`, read_at: null, created_at: nowIso() }).catch(() => {});
    }
  }
  return renewed;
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

/**
 * For Admin → Overview: this month's AI Tips Pro income (Lagos calendar month, refunds netted off, kobo), how many plans were sold,
 * and how many members have Pro now, to set against what the paid data feeds cost.
 */
export async function proThisMonth(now = Date.now()) {
  const lagos = new Date(now + 3_600_000);
  const start = new Date(Date.UTC(lagos.getUTCFullYear(), lagos.getUTCMonth(), 1) - 3_600_000).toISOString();
  const [m, r] = await Promise.all([
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("tips_pro")} WHERE until > $1`, [new Date(now).toISOString()]),
    sql<{ income: number; sold: number }>(
      `SELECT COALESCE(-SUM(amount), 0)::bigint AS income, COUNT(*) FILTER (WHERE amount < 0)::int AS sold FROM ${tableName("ledger_entries")}
        WHERE kind = 'tips_pro' AND status = 'completed' AND created_at >= $1`,
      [start],
    ),
  ]);
  return { members: Number(m.rows[0]?.n ?? 0), income: Number(r.rows[0]?.income ?? 0), sold: Number(r.rows[0]?.sold ?? 0), monthStart: start };
}

/**
 * Invite reward: when a member's invited friend (users.referred_by) buys Pro with money for the first time, the inviter gets `days`
 * free Pro days (added on to their Pro, or starting now). Once per friend, ever: the notification has a fixed id (prv<friend>) and
 * is written in the same transaction as the days, so a second purchase or a second server can't give the days again. Never throws.
 */
export async function rewardProInviter(friendId: string, days: number, now = Date.now()): Promise<boolean> {
  try {
    if (!(days > 0)) return false;
    const friend = await get<{ referred_by: string | null; name: string }>("users", friendId);
    const inviterId = friend?.referred_by;
    if (!inviterId || inviterId === friendId) return false;
    const inviter = await get<{ disabled: boolean | null }>("users", inviterId).catch(() => null);
    if (!inviter || inviter.disabled) return false;
    if (await get("notifications", `prv${friendId}`).catch(() => null)) return false;
    return await withLock(`funding:${inviterId}`, async () => {
      const row = await get<ProRow>("tips_pro", inviterId);
      const from = row && Date.parse(row.until) > now ? Date.parse(row.until) : now;
      const until = new Date(from + days * DAY).toISOString();
      const at = nowIso();
      const first = friend.name.trim().split(/\s+/)[0] || "Your friend";
      const end = new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      await transact([
        op.create("notifications", `prv${friendId}`, { user_id: inviterId, title: `${days} free Pro days for your invite 💎`, body: `${first}, who joined with your link, bought AI Tips Pro. Thank you! You're Pro until ${end}.`, read_at: null, created_at: at }),
        row ? op.update("tips_pro", inviterId, { until, updated_at: at }) : op.create("tips_pro", inviterId, { until, plan: "gift", auto_renew: false, updated_at: at }),
      ]);
      return true;
    });
  } catch {
    return false;
  }
}

/** Has this member ever had Pro (bought or trial)? A free trial is only for members who never have. */
export const hadPro = async (userId: string) => Boolean(await get<ProRow>("tips_pro", userId));

/**
 * Free AI Tips Pro trial: once per account, only for members who have never had Pro. Nothing is charged, now or when it ends
 * (auto-renew stays off unless the member switches it on, and then renews to the monthly plan).
 */
export async function startProTrial(userId: string, days: number, now = Date.now()): Promise<{ ok: true; message: string; until: string } | { ok: false; error: string }> {
  if (!(days > 0)) return { ok: false, error: "There's no free trial right now." };
  return withLock(`funding:${userId}`, async () => {
    if (await get<ProRow>("tips_pro", userId)) return { ok: false as const, error: "The free trial is for members who haven't had Pro before." };
    const until = new Date(now + days * DAY).toISOString();
    const at = nowIso();
    await transact([
      op.create("tips_pro", userId, { until, plan: "trial", auto_renew: false, updated_at: at }),
      op.create("notifications", newId(), { user_id: userId, title: "Your free AI Tips Pro trial has started 💎", body: `You have Pro free for ${days} day${days === 1 ? "" : "s"}: extra tips, the Pro accumulator, full Live Scores and the Pro channel. Nothing is charged when it ends.`, read_at: null, created_at: at }),
    ]);
    const end = new Date(until).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
    return { ok: true as const, message: `Your free Pro trial runs until ${end}. Enjoy!`, until };
  });
}

export type ProSales = {
  today: number; week: number; month: number;
  /** Plans paid in the last 30 days, by kind (auto-renewals counted on their own). */
  sold30: { week: number; month: number; quarter: number; renewals: number };
  trials30: number; trialsPaid30: number;
  daily: { day: string; income: number; sold: number; trials: number }[];
  weekly: { start: string; income: number; sold: number; trials: number }[];
};

/**
 * For Admin → Pro sales: AI Tips Pro income (kobo) by day for 30 days and by week for 8, plans sold by kind, free trials started
 * and how many of those members went on to pay. Days are Lagos days. Trials come from the audit log ("started the free AI Tips
 * Pro trial"), because a trial's tips_pro row is overwritten when the member buys.
 */
export async function proSales(now = Date.now()): Promise<ProSales> {
  const lagosDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);
  const since = new Date(now - 56 * DAY).toISOString();
  const [buys, trials] = await Promise.all([
    sql<{ user_id: string; amount: number; description: string; created_at: string | Date }>(
      `SELECT user_id, amount, description, created_at FROM ${tableName("ledger_entries")} WHERE kind = 'tips_pro' AND status = 'completed' AND created_at >= $1`,
      [since],
    ),
    sql<{ actor_id: string | null; created_at: string | Date }>(`SELECT actor_id, created_at FROM ${tableName("audit_log")} WHERE action = 'started the free AI Tips Pro trial' AND created_at >= $1`, [since]),
  ]);
  const b = buys.rows.map((r) => ({ user: r.user_id, amount: -Number(r.amount), desc: r.description, at: new Date(r.created_at).getTime() }));
  const t = trials.rows.map((r) => ({ user: r.actor_id, at: new Date(r.created_at).getTime() }));
  const sum = (from: number) => b.filter((x) => x.at >= from).reduce((s, x) => s + x.amount, 0);
  const todayStart = Date.parse(`${lagosDay(now)}T00:00:00+01:00`);
  const m30 = now - 30 * DAY;
  const daily = Array.from({ length: 30 }, (_, i) => {
    const day = lagosDay(now - (29 - i) * DAY);
    const from = Date.parse(`${day}T00:00:00+01:00`), to = from + DAY;
    const inDay = b.filter((x) => x.at >= from && x.at < to);
    return { day, income: inDay.reduce((s, x) => s + x.amount, 0), sold: inDay.filter((x) => x.amount > 0).length, trials: t.filter((x) => x.at >= from && x.at < to).length };
  });
  const weekly = Array.from({ length: 8 }, (_, i) => {
    const from = todayStart - (7 * (7 - i) + 6) * DAY, to = from + 7 * DAY;
    const inWeek = b.filter((x) => x.at >= from && x.at < to);
    return { start: lagosDay(from), income: inWeek.reduce((s, x) => s + x.amount, 0), sold: inWeek.filter((x) => x.amount > 0).length, trials: t.filter((x) => x.at >= from && x.at < to).length };
  });
  const recent = b.filter((x) => x.at >= m30 && x.amount > 0);
  const trialUsers = t.filter((x) => x.at >= m30 && x.user);
  return {
    today: sum(todayStart), week: sum(now - 7 * DAY), month: sum(m30),
    sold30: {
      week: recent.filter((x) => x.desc.includes("7 days") && !x.desc.includes("auto-renewal")).length,
      month: recent.filter((x) => x.desc.includes("30 days") && !x.desc.includes("auto-renewal")).length,
      quarter: recent.filter((x) => x.desc.includes("90 days") && !x.desc.includes("auto-renewal")).length,
      renewals: recent.filter((x) => x.desc.includes("auto-renewal")).length,
    },
    trials30: trialUsers.length,
    trialsPaid30: trialUsers.filter((tr) => b.some((x) => x.user === tr.user && x.at > tr.at && x.amount > 0)).length,
    daily, weekly,
  };
}
