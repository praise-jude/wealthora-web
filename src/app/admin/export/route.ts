import { audit } from "@/server/audit";
import { clientIp, getCurrentUser } from "@/server/auth";
import { getAdminOverview, listWithdrawals } from "@/server/queries/admin";
import { can } from "@/server/rbac";

export const dynamic = "force-dynamic";

const csvCell = (v: unknown) => {
  const s = String(v ?? "");
  // Quote, escape quotes, and neutralise spreadsheet formula injection.
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const row = (cells: unknown[]) => cells.map(csvCell).join(",");

/** CSV export of the overview for the selected period. Requires reports.export. */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "reports.export")) return new Response("Forbidden", { status: 403 });

  const daysParam = Number(new URL(request.url).searchParams.get("days"));
  const days = [7, 30, 90].includes(daysParam) ? daysParam : 30;
  const o = await getAdminOverview(user, days);
  const withdrawals = await listWithdrawals(user, { limit: 1000 });

  const lines = [
    row([`Wealthora Bet Admin export · last ${days} days · generated ${new Date().toISOString()}`]),
    "",
    row(["Metric", "Value", "Change"]),
    ...o.metrics.map((m) => row([m.label, m.value, m.delta])),
    "",
    row(["Period ending", "Deposits (NGN)", "Investments (NGN)", "Withdrawals (NGN)"]),
    ...o.moneyFlow.map((f) => row([f.period, f.deposits.toFixed(2), f.investments.toFixed(2), f.withdrawals.toFixed(2)])),
    "",
    row(["Withdrawal ref", "User", "KYC", "Amount (NGN)", "Method", "Risk", "Status", "Decided by", "Reason", "Requested"]),
    ...withdrawals.map((w) => row([w.ref, w.user, w.kycLevel, w.amount.toFixed(2), w.method, w.risk, w.status, w.decidedBy, w.reason, w.createdAt])),
  ];

  await audit({ actor: user, action: `exported admin report (last ${days} days)`, ip: await clientIp() });

  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="wealthora-report-${days}d-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
