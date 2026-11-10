import type { Metadata } from "next";
import { PayoutTable } from "@/components/admin/PayoutTable";
import { WithdrawalsTable } from "@/components/admin/WithdrawalsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { listWithdrawals } from "@/server/queries/admin";
import { getSettings } from "@/server/settings";
import { PAYOUT_NAMES, payoutProvider } from "@/server/payouts";

export const metadata: Metadata = { title: "Withdrawals" };

export default async function AdminWithdrawalsPage() {
  const admin = await requireAdmin("withdrawals.review");
  const [open, approved, history] = await Promise.all([listWithdrawals(admin, { open: true, limit: 200 }), listWithdrawals(admin, { approved: true, limit: 200 }), listWithdrawals(admin, { decided: true, limit: 100 })]);

  return (
    <>
      <WithdrawalsTable rows={open} threshold={(await getSettings()).withdrawalThreshold} canDecide title={`Awaiting review (${open.length})`} />
      <PayoutTable rows={approved} provider={(() => { const p = payoutProvider(); return p ? PAYOUT_NAMES[p] : null; })()} />
      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Decision history</CardTitle>
        <ul className="m-0 list-none p-0">
          {history.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-[13px]">
              <span className="w-24 font-mono text-body">{w.ref}</span>
              <span className="min-w-0 flex-1">
                <strong>{w.user}</strong> · {w.method}
                <span className="block text-xs text-muted">
                  {w.decidedBy ?? "—"} · {w.createdAt}
                  {w.reason ? ` · “${w.reason}”` : ""}
                  {w.payoutRef ? ` · payout ref ${w.payoutRef}` : ""}
                </span>
              </span>
              <span className="font-bold">{formatMoney(w.amount)}</span>
              <StatusBadge tone={w.status === "paid" ? "success" : w.status === "returned" ? "warning" : "danger"}>{w.status === "paid" ? "Paid" : w.status === "returned" ? "Returned" : "Rejected"}</StatusBadge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
