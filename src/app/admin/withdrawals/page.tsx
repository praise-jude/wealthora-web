import type { Metadata } from "next";
import { WithdrawalsTable } from "@/components/admin/WithdrawalsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { listWithdrawals, SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";

export const metadata: Metadata = { title: "Withdrawals" };

export default async function AdminWithdrawalsPage() {
  const admin = await requireAdmin("withdrawals.review");
  const [open, history] = await Promise.all([listWithdrawals(admin, { open: true, limit: 200 }), listWithdrawals(admin, { decided: true, limit: 100 })]);

  return (
    <>
      <WithdrawalsTable rows={open} threshold={SECOND_APPROVER_THRESHOLD} canDecide title={`Awaiting review (${open.length})`} />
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
                </span>
              </span>
              <span className="font-bold">{formatMoney(w.amount)}</span>
              <StatusBadge tone={w.status === "approved" ? "success" : "danger"}>{w.status === "approved" ? "Approved" : "Rejected"}</StatusBadge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
