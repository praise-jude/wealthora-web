import "server-only";
import { formatCompactMoney, formatDateTime, formatMoney, formatTime, timeAgo } from "@/lib/format";
import type { AdminOverview, HealthState, Risk, Withdrawal, WithdrawalStatus } from "@/lib/types";
import { count, getMany, list, listAll, ping, Q, ttl } from "../appwrite";
import type { SessionUser } from "../auth";
import { can } from "../rbac";
import { mailConfigured } from "../mail";
import { paystackEnabled } from "../paystack";
import { paybetaEnabled, paybetaIsTest } from "../paybeta";
import { telegramWebhookInfo } from "../telegram";
import { assistantStatus } from "@/server/assistant";
import { repairHistory } from "@/server/autorepair";

const K = 100;

const sinceIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const OPEN = ["pending_review", "awaiting_second_approval"];

function delta(periodValue: number, total: number): string {
  const prev = total - periodValue;
  if (periodValue === 0) return "+0.0%";
  if (prev <= 0) return "New";
  return `+${((periodValue / prev) * 100).toFixed(1)}%`;
}

/** Sidebar badge counts. A user has at most one pending KYC row (reviews update it in place). */
export const adminBadges = (): Promise<Record<string, number>> => ttl("badges", 8_000, freshBadges);

export async function freshBadges(): Promise<Record<string, number>> {
  const [kyc, payments, withdrawals, support, fraud, crypto] = await Promise.all([
    count("kyc_submissions", [Q.equal("status", "pending")]),
    count("bank_deposits", [Q.equal("status", OPEN)]),
    count("withdrawals", [Q.equal("status", [...OPEN, "approved"])]),
    count("support_tickets", [Q.equal("status", "open")]),
    count("fraud_flags", [Q.equal("status", "open")]),
    count("crypto_deposits", [Q.equal("status", OPEN)]),
  ]);
  return { kyc, payments, withdrawals, support, fraud, crypto };
}

type WRow = {
  ref: string; user_id: string; amount: number; method: string; risk: Risk; status: WithdrawalStatus; created_at: string;
  first_approver_id: string | null; decided_by: string | null; reason: string | null; destination: string | null; payout_ref: string | null;
};

export async function listWithdrawals(viewer: SessionUser, opts: { open?: boolean; approved?: boolean; decided?: boolean; limit?: number } = {}): Promise<Withdrawal[]> {
  const filters = opts.open ? [Q.equal("status", OPEN)] : opts.approved ? [Q.equal("status", "approved")] : opts.decided ? [Q.equal("status", ["processing", "paid", "returned", "rejected"])] : [];
  const { rows } = await list<WRow>("withdrawals", [...filters, Q.desc("created_at"), Q.limit(opts.limit ?? 50)]);

  const userIds = rows.flatMap((r) => [r.user_id, r.first_approver_id, r.decided_by]).filter((x): x is string => !!x);
  const [users, verified] = await Promise.all([
    getMany<{ name: string }>("users", userIds),
    rows.length
      ? listAll<{ user_id: string; level: number | null }>("kyc_submissions", [Q.equal("user_id", [...new Set(rows.map((r) => r.user_id))].slice(0, 100)), Q.equal("status", "verified"), Q.select(["user_id", "level"])])
      : Promise.resolve([]),
  ]);
  const levelOf = new Map(verified.map((k) => [k.user_id, k.level ?? 1]));

  return rows.map((r) => {
    const level = levelOf.get(r.user_id);
    return {
      id: r.$id,
      ref: r.ref,
      user: users.get(r.user_id)?.name ?? "Unknown user",
      kycLevel: level ? `KYC Level ${level}` : "Not verified",
      amount: r.amount / K,
      method: r.method,
      risk: r.risk,
      status: r.status,
      firstApprover: r.first_approver_id ? (users.get(r.first_approver_id)?.name ?? null) : null,
      firstApprovedByViewer: r.first_approver_id === viewer.id,
      decidedBy: r.decided_by ? (users.get(r.decided_by)?.name ?? null) : null,
      reason: r.reason,
      destination: r.destination,
      payoutRef: r.payout_ref,
      createdAt: formatDateTime(r.created_at),
    };
  });
}

export async function listAudit(limit = 5) {
  const { rows } = await list<{ created_at: string; actor_label: string; action: string; target: string | null; reason: string | null; ip: string | null }>("audit_log", [
    Q.desc("created_at"),
    Q.limit(limit),
  ]);
  return rows.map((a) => ({ id: a.$id, time: formatTime(a.created_at), when: formatDateTime(a.created_at), actor: a.actor_label, action: a.action, reason: a.reason, ip: a.ip }));
}

/** Provider rows show "Not configured" until their key is present in the server environment. */
export const systemHealth = (): Promise<AdminOverview["health"]> => ttl("health", 20_000, probeHealth);

async function probeHealth(): Promise<AdminOverview["health"]> {
  const t0 = performance.now();
  let dbState: HealthState = "ok";
  try {
    await ping();
  } catch {
    dbState = "down";
  }
  const dbMs = performance.now() - t0;
  const configured = (key: string) => Boolean(process.env[key]);
  const provider = (name: string, key: string, recentFailures = 0): { name: string; value: string; state: HealthState } =>
    !configured(key) ? { name, value: "Not configured", state: "degraded" } : recentFailures > 0 ? { name, value: "Degraded", state: "degraded" } : { name, value: "OK", state: "ok" };
  // Webhooks are the real ones this site receives: Telegram (registered with Telegram) and Paystack (needs its secret key).
  const tg = await telegramWebhookInfo().catch(() => null);
  const tgOk = Boolean(tg?.url) && !tg?.lastError;
  const psOk = paystackEnabled();
  const webhooks: { name: string; value: string; state: HealthState } = {
    name: "Webhooks",
    value: `Telegram ${tg?.url ? (tg.lastError ? "error" : "active") : "off"} · Paystack ${psOk ? "ready" : "off"}`,
    state: tgOk || psOk ? (tg?.url && tg.lastError ? "degraded" : "ok") : "degraded",
  };
  return [
    { name: "API", value: "OK", state: "ok" },
    { name: "Database", value: dbState === "down" ? "Unreachable" : `${Math.max(1, Math.round(dbMs))}ms`, state: dbState === "ok" && dbMs > 1500 ? "degraded" : dbState },
    // Card deposits are switched on once Paystack approves the business: until then "Off", not a fault.
    configured("PAYSTACK_SECRET_KEY") ? provider("Paystack", "PAYSTACK_SECRET_KEY") : { name: "Paystack", value: "Off (awaiting approval)", state: "ok" as HealthState },
    await cryptoWalletsRow(),
    mailConfigured() ? { name: "Email", value: "OK", state: "ok" } : { name: "Email", value: "Not configured", state: "degraded" },
    // Optional extras: shown so you can see what is switched on, but they never count as a problem.
    { name: "SMS alerts (Termii)", value: process.env.TERMII_API_KEY ? (process.env.TERMII_SENDER_ID ? `OK · sender ${process.env.TERMII_SENDER_ID} (falls back to Termii numbers until approved)` : "OK · from Termii numbers (no sender ID)") : "Off (optional)", state: "ok" },
    { name: "WhatsApp alerts to members (Termii)", value: process.env.TERMII_API_KEY && process.env.TERMII_WHATSAPP_ID ? "OK" : "Off (optional)", state: "ok" },
    { name: "WhatsApp admin alerts (Meta)", value: process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID ? (process.env.WHATSAPP_ALERT_TEMPLATE ? "OK · template" : "OK · needs a message from you every 24 h (or an alert template)") : "Off (optional)", state: "ok" },
    { name: "Secrets key", value: process.env.SECRETS_KEY ? "Set: two-step secrets are encrypted" : "NOT SET: add SECRETS_KEY in Vercel so two-step secrets are encrypted", state: process.env.SECRETS_KEY ? "ok" : "degraded" },
    { name: "Sports data feed", value: process.env.SPORTS_FEED_KEY ? "Connected" : "Off (optional)", state: "ok" },
    { name: "USSD betting", value: process.env.USSD_SECRET ? "On" : "Off (optional)", state: "ok" },
    {
      name: "AI assistant",
      value: ({ claude: "Claude", gemini: "Gemini", groq: "Groq" } as Record<string, string>)[assistantStatus().provider ?? ""] ?? "Off (optional)",
      state: "ok",
    },
    { name: "Automatic ID checks", value: process.env.DOJAH_APP_ID && process.env.DOJAH_SECRET_KEY ? "Connected (Dojah)" : "Off (optional)", state: "ok" },
    { name: "Paybeta (VTU/bills)", value: paybetaEnabled() ? (paybetaIsTest() ? "Sandbox key" : "Connected") : "Off (optional)", state: "ok" },
    { name: "Queue", value: "Inline", state: "ok" },
    await (async () => {
      // The latest auto-repair run: when, and whether anything needs a person.
      const last = (await repairHistory(1).catch(() => []))[0];
      if (!last) return { name: "Auto-repair", value: "Not run yet", state: "ok" as const };
      const mins = Math.round((Date.now() - new Date(last.at).getTime()) / 60_000);
      const ago = mins < 60 ? `${mins} min ago` : `${Math.round(mins / 60)} h ago`;
      return last.warnings || last.errors
        ? { name: "Auto-repair", value: `${last.warnings + last.errors} need you · ${ago}`, state: "degraded" as const }
        : { name: "Auto-repair", value: `OK · ${ago}`, state: "ok" as const };
    })(),
    webhooks,
  ];
}

/** Crypto deposits go to company wallets the admin controls (no third-party provider), so health = active wallets exist. */
async function cryptoWalletsRow(): Promise<{ name: string; value: string; state: HealthState }> {
  const n = await count("crypto_wallets", [Q.equal("status", "active")]).catch(() => 0);
  return n > 0 ? { name: "Crypto wallets", value: `OK · ${n} active`, state: "ok" } : { name: "Crypto wallets", value: "No active wallet", state: "degraded" };
}

type LedgerLite = { kind: string; wallet: string; amount: number; created_at: string };

export async function getAdminOverview(viewer: SessionUser, days: number): Promise<AdminOverview> {
  const since = sinceIso(days);
  const sinceMs = Date.now() - days * 86_400_000;

  const [users, usersNew, verified, verifiedNew, ledger, wdApproved, fraudOpen, fraudToday, fraudKinds, oldestKyc, badges, openWd, failedByProvider, awaitingYou, wdOpen, audit, health] =
    await Promise.all([
      count("users", [Q.equal("role", "user")]),
      count("users", [Q.equal("role", "user"), Q.gt("created_at", since)]),
      count("kyc_submissions", [Q.equal("status", "verified")]),
      count("kyc_submissions", [Q.equal("status", "verified"), Q.gt("reviewed_at", since)]),
      listAll<LedgerLite>("ledger_entries", [Q.equal("status", "completed"), Q.select(["kind", "wallet", "amount", "created_at"])]),
      listAll<{ amount: number; decided_at: string }>("withdrawals", [Q.equal("status", ["approved", "paid"]), Q.select(["amount", "decided_at"])]),
      count("fraud_flags", [Q.equal("status", "open")]),
      count("fraud_flags", [Q.equal("status", "open"), Q.gt("created_at", sinceIso(1))]),
      listAll<{ kind: string }>("fraud_flags", [Q.equal("status", "open"), Q.select(["kind"])]),
      list<{ created_at: string }>("kyc_submissions", [Q.equal("status", "pending"), Q.asc("created_at"), Q.limit(1)]),
      freshBadges(),
      listAll<{ amount: number }>("withdrawals", [Q.equal("status", OPEN), Q.select(["amount"])]),
      listAll<{ provider: string | null }>("ledger_entries", [Q.equal("status", "failed"), Q.gt("created_at", sinceIso(30)), Q.select(["provider"])]),
      can(viewer.role, "withdrawals.review") ? count("withdrawals", [Q.equal("status", "awaiting_second_approval"), Q.notEqual("first_approver_id", viewer.id)]) : Promise.resolve(0),
      listWithdrawals(viewer, { open: true, limit: 4 }),
      listAudit(5),
      systemHealth(),
    ]);

  // ---- metrics ----
  const deposits = ledger.filter((r) => r.kind === "deposit" || r.kind === "crypto_deposit");
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + Math.abs(r.amount), 0) / K;
  const inPeriod = <T extends { created_at: string }>(rows: T[]) => rows.filter((r) => r.created_at > since);
  const rewards = ledger.filter((r) => r.wallet === "reward" && r.amount > 0);

  // Real-money betting only (demo bets never touch the ledger).
  const stakes = ledger.filter((r) => r.kind === "bet_stake");
  const wins = ledger.filter((r) => r.kind === "bet_win" || r.kind === "bet_cashout");

  const depTotal = sum(deposits);
  const wdTotal = sum(wdApproved);
  const stakeTotal = sum(stakes);
  const winTotal = sum(wins);
  const rewTotal = sum(rewards);
  const metrics: AdminOverview["metrics"] = [
    { label: "Users", value: users.toLocaleString("en-US"), delta: delta(usersNew, users) },
    { label: "Verified users", value: verified.toLocaleString("en-US"), delta: delta(verifiedNew, verified) },
    { label: "Total deposits", value: formatCompactMoney(depTotal), delta: delta(sum(inPeriod(deposits)), depTotal) },
    { label: "Total withdrawals", value: formatCompactMoney(wdTotal), delta: delta(sum(wdApproved.filter((w) => w.decided_at > since)), wdTotal) },
    { label: "Total staked", value: formatCompactMoney(stakeTotal), delta: delta(sum(inPeriod(stakes)), stakeTotal) },
    { label: "Winnings and cash-outs paid", value: formatCompactMoney(winTotal), delta: delta(sum(inPeriod(wins)), winTotal) },
    { label: "Rewards paid", value: formatCompactMoney(rewTotal), delta: delta(sum(inPeriod(rewards)), rewTotal) },
    { label: "Fraud alerts", value: String(fraudOpen), delta: `+${fraudToday} today`, negative: true },
  ];

  // ---- money flow: 10 equal buckets across the selected period ----
  const buckets = 10;
  const size = (days * 86_400_000) / buckets;
  const moneyFlow = Array.from({ length: buckets }, (_, i) => ({
    period: new Date(sinceMs + (i + 1) * size).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    deposits: 0,
    investments: 0,
    withdrawals: 0,
  }));
  const bucketOf = (iso: string) => Math.min(buckets - 1, Math.max(0, Math.floor((new Date(iso).getTime() - sinceMs) / size)));
  for (const r of ledger) {
    if (r.created_at <= since) continue;
    if (r.kind === "bet_stake") moneyFlow[bucketOf(r.created_at)]!.investments += Math.abs(r.amount) / K;
    else if (r.kind === "deposit" || r.kind === "crypto_deposit") moneyFlow[bucketOf(r.created_at)]!.deposits += r.amount / K;
  }
  for (const w of wdApproved) if (w.decided_at > since) moneyFlow[bucketOf(w.decided_at)]!.withdrawals += w.amount / K;

  // ---- action queue ----
  const kindCounts = new Map<string, number>();
  for (const f of fraudKinds) kindCounts.set(f.kind, (kindCounts.get(f.kind) ?? 0) + 1);
  const fraudSub = [...kindCounts].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k.replace("_", "-")}`).join(", ");
  const providers = [...new Set(failedByProvider.map((p) => p.provider ?? "unknown"))].map((p) => p.charAt(0).toUpperCase() + p.slice(1));

  const queue: AdminOverview["queue"] = [
    { kind: "kyc", label: "Pending KYC", sub: oldestKyc.rows[0] ? `Oldest submitted ${timeAgo(oldestKyc.rows[0].created_at)}` : "Queue is clear", count: badges.kyc!, href: "/admin/kyc" },
    { kind: "withdrawals", label: "Withdrawals to review or pay", sub: `${formatCompactMoney(sum(openWd))} total`, count: badges.withdrawals!, href: "/admin/withdrawals" },
    { kind: "fraud", label: "Fraud investigations", sub: fraudSub || "No open cases", count: badges.fraud!, href: "/admin/fraud" },
    { kind: "payments", label: "Payment failures", sub: providers.length ? `${providers.join(", ")} · last 30 days` : "No failures", count: failedByProvider.length, href: "/admin/payments" },
    {
      kind: "approvals",
      label: "Approvals awaiting you",
      sub: awaitingYou ? `${awaitingYou} ${awaitingYou > 1 ? "withdrawals need" : "withdrawal needs"} your second approval` : "Nothing waiting on you",
      count: awaitingYou,
      href: "/admin/withdrawals",
    },
  ];

  return { metrics, moneyFlow, queue, withdrawals: wdOpen, audit: audit.map((a) => ({ id: a.id, time: a.time, actor: a.actor, action: a.action })), health };
}

export async function pendingKyc() {
  const { rows } = await list<{ user_id: string; id_type: string; id_last4: string; level: number | null; created_at: string; dob?: string | null; auto_check?: string | null }>("kyc_submissions", [Q.equal("status", "pending"), Q.asc("created_at"), Q.limit(200)]);
  const users = await getMany<{ name: string; email: string; }>("users", rows.map((r) => r.user_id));
  return rows.map((k) => ({
    id: k.$id,
    seq: k.$sequence,
    user_id: k.user_id,
    user_seq: users.get(k.user_id)?.$sequence ?? "",
    name: users.get(k.user_id)?.name ?? "Unknown user",
    email: users.get(k.user_id)?.email ?? "",
    id_type: k.id_type,
    id_last4: k.id_last4,
    dob: k.dob ?? null,
    autoCheck: k.auto_check ?? null,
    submitted: timeAgo(k.created_at),
  }));
}

export async function search(term: string) {
  const [users, ledger, withdrawals] = await Promise.all([
    list<{ name: string; email: string; role: string }>("users", [Q.or([Q.contains("name", term), Q.contains("email", term), Q.contains("referral_code", term)]), Q.limit(10)]),
    list<{ user_id: string; ref: string; description: string; amount: number; status: string }>("ledger_entries", [Q.or([Q.contains("ref", term), Q.contains("description", term)]), Q.desc("created_at"), Q.limit(10)]),
    list<{ user_id: string; ref: string; amount: number; status: string }>("withdrawals", [Q.contains("ref", term), Q.desc("created_at"), Q.limit(10)]),
  ]);
  // Also match withdrawals by the user's name.
  const byUser = users.rows.length ? await list<{ user_id: string; ref: string; amount: number; status: string }>("withdrawals", [Q.equal("user_id", users.rows.map((u) => u.$id)), Q.desc("created_at"), Q.limit(10)]) : { rows: [] };
  const allWd = [...withdrawals.rows, ...byUser.rows.filter((w) => !withdrawals.rows.some((x) => x.$id === w.$id))].slice(0, 10);
  const names = await getMany<{ name: string }>("users", [...ledger.rows.map((l) => l.user_id), ...allWd.map((w) => w.user_id)]);
  return {
    users: users.rows.map((u) => ({ id: u.$id, seq: u.$sequence, name: u.name, email: u.email, role: u.role })),
    transactions: ledger.rows.map((t) => ({ id: t.$id, ref: t.ref, description: t.description, amount: formatMoney(t.amount / K), status: t.status, name: names.get(t.user_id)?.name ?? "Unknown user" })),
    withdrawals: allWd.map((w) => ({ id: w.$id, ref: w.ref, name: names.get(w.user_id)?.name ?? "Unknown user", amount: formatMoney(w.amount / K), status: w.status })),
  };
}
