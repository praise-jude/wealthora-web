import { audit } from "@/server/audit";
import { clientIp, getCurrentUser } from "@/server/auth";
import { getMany, listAll, Q } from "@/server/appwrite";
import { can } from "@/server/rbac";
import { profitAndLoss } from "@/server/queries/pnl";

export const dynamic = "force-dynamic";

const K = 100;
const cell = (v: unknown) => {
  const s = String(v ?? "");
  // Quote, escape quotes, and neutralise spreadsheet formula injection.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const line = (cells: unknown[]) => cells.map(cell).join(",");

type Builder = (since: string | null) => Promise<{ head: string[]; rows: unknown[][] }>;
const after = (since: string | null) => (since ? [Q.gt("created_at", since)] : []);

const builders: Record<string, Builder> = {
  members: async (since) => {
    const u = await listAll<{ name: string; email: string; role: string; disabled: boolean | null; referral_code: string; created_at: string }>("users", [
      ...after(since),
      Q.select(["name", "email", "role", "disabled", "referral_code", "created_at"]),
    ]);
    return { head: ["Name", "Email", "Role", "Suspended", "Referral code", "Joined"], rows: u.map((r) => [r.name, r.email, r.role, r.disabled ? "yes" : "no", r.referral_code, r.created_at]) };
  },
  ledger: async (since) => {
    const l = await listAll<{ user_id: string; wallet: string; amount: number; kind: string; status: string; ref: string; description: string; created_at: string }>("ledger_entries", after(since));
    const users = await getMany<{ email: string }>("users", l.map((r) => r.user_id));
    return {
      head: ["Reference", "Member", "Wallet", "Kind", "Status", "Amount (NGN)", "Description", "Date"],
      rows: l.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => [r.ref, users.get(r.user_id)?.email ?? "", r.wallet, r.kind, r.status, (r.amount / K).toFixed(2), r.description, r.created_at]),
    };
  },
  withdrawals: async (since) => {
    const w = await listAll<{ ref: string; user_id: string; amount: number; method: string; risk: string; status: string; reason: string | null; created_at: string }>("withdrawals", after(since));
    const users = await getMany<{ email: string }>("users", w.map((r) => r.user_id));
    return { head: ["Reference", "Member", "Amount (NGN)", "Method", "Risk", "Status", "Reason", "Requested"], rows: w.map((r) => [r.ref, users.get(r.user_id)?.email ?? "", (r.amount / K).toFixed(2), r.method, r.risk, r.status, r.reason ?? "", r.created_at]) };
  },
  bets: async (since) => {
    const b = await listAll<{ user_id: string; wallet: string | null; ref: string; stake: number; odds: number; legs: number; status: string; payout: number | null; created_at: string; boost_bps?: number | null; free_bet_id?: string | null }>("bets", after(since));
    const users = await getMany<{ email: string }>("users", b.map((r) => r.user_id));
    return {
      head: ["Reference", "Member", "Money", "Picks", "Stake (NGN)", "Odds", "Status", "Paid out (NGN)", "Placed", "Free bet", "Boost %"],
      rows: b
        .sort((x, y) => y.created_at.localeCompare(x.created_at))
        .map((r) => [r.ref, users.get(r.user_id)?.email ?? "", r.wallet === "real" ? "real" : "demo", r.legs, (r.stake / K).toFixed(2), (r.odds / 100).toFixed(2), r.status, ((r.payout ?? 0) / K).toFixed(2), r.created_at, r.free_bet_id ? "yes" : "no", ((r.boost_bps ?? 0) / 100).toString()]),
    };
  },
  pnl: async (since) => {
    const days = since ? Math.round((Date.now() - new Date(since).getTime()) / 86_400_000) : 366;
    const p = await profitAndLoss(days);
    const ngn = (k: number) => (k / K).toFixed(2);
    return {
      head: ["Day", "Stakes (NGN)", "Paid out (NGN)", "Kept (NGN)", "Rewards paid (NGN)", "Agent commission (NGN)", "Deposits (NGN)", "Withdrawals paid (NGN)"],
      rows: p.daily.map((d) => [d.day, ngn(d.stakes), ngn(d.payouts), ngn(d.kept), ngn(d.rewards), ngn(d.commission), ngn(d.deposits), ngn(d.withdrawals)]),
    };
  },
  support: async (since) => {
    const t = await listAll<{ user_id: string; subject: string; status: string; category: string | null; created_at: string }>("support_tickets", after(since));
    const users = await getMany<{ email: string }>("users", t.map((r) => r.user_id));
    return { head: ["Member", "Title", "About", "Status", "Opened"], rows: t.map((r) => [users.get(r.user_id)?.email ?? "", r.subject, r.category ?? "", r.status, r.created_at]) };
  },
};

/** CSV downloads for finance and operations. Needs reports.export and is written to the audit log. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "reports.export")) return new Response("Forbidden", { status: 403 });
  const params = new URL(request.url).searchParams;
  const type = params.get("type") ?? "";
  const build = builders[type];
  if (!build) return new Response("Unknown report", { status: 400 });
  // Members and support lists include people's emails, so keep them to roles that already see users.
  if ((type === "members" || type === "support") && !can(user.role, "users.read")) return new Response("Forbidden", { status: 403 });
  const days = Number(params.get("days"));
  const since = [7, 30, 90, 365].includes(days) ? new Date(Date.now() - days * 86_400_000).toISOString() : null;

  const { head, rows } = await build(since);
  await audit({ actor: user, action: `exported ${type} report (${since ? `last ${days} days` : "all time"}, ${rows.length} rows)`, ip: await clientIp() });
  return new Response("﻿" + [line(head), ...rows.map(line)].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="wealthora-${type}-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
