import type { Metadata } from "next";
import { BankAccountsAdmin } from "@/components/admin/BankAccountsAdmin";
import { BankDepositsTable } from "@/components/admin/BankDepositsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";
import { paystackEnabled } from "@/server/paystack";
import { listBankAccounts, listBankDeposits, listPairings } from "@/server/queries/bank";
import { listCardPayments } from "@/server/queries/cards";

export const metadata: Metadata = { title: "Payments" };

export default async function AdminPaymentsPage() {
  const admin = await requireAdmin("deposits.review");
  const [open, history, accounts, pairings, cards] = await Promise.all([
    listBankDeposits(admin, { open: true, limit: 200 }),
    listBankDeposits(admin, { decided: true, limit: 60 }),
    listBankAccounts(),
    listPairings(40),
    listCardPayments(40),
  ]);

  return (
    <>
      <BankDepositsTable rows={open} threshold={SECOND_APPROVER_THRESHOLD} />
      <BankAccountsAdmin accounts={accounts} pairings={pairings} />

      <Card className="flex flex-col gap-1.5 p-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Online payments (Paystack)</CardTitle>
          <StatusBadge tone={paystackEnabled() ? "success" : "warning"}>{paystackEnabled() ? "Connected" : "Not connected"}</StatusBadge>
        </div>
        {!paystackEnabled() && (
          <p className="m-0 mb-1 text-xs leading-relaxed text-muted">
            Set PAYSTACK_SECRET_KEY to turn on instant card / bank / USSD payments, and give Paystack this webhook URL: /api/webhooks/paystack on your site.
          </p>
        )}
        {cards.length === 0 ? (
          <p className="m-0 text-sm text-muted">No online payments yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {cards.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <strong>{c.user}</strong> · <span className="font-mono">{c.reference}</span>
                  <span className="block text-xs text-muted">
                    {c.createdAt}
                    {c.channel ? ` · ${c.channel}` : ""}
                  </span>
                </span>
                <span className="font-bold">{formatMoney(c.amount)}</span>
                <StatusBadge tone={c.status === "success" ? "success" : c.status === "failed" ? "danger" : "warning"}>{c.status === "success" ? "Credited" : c.status === "failed" ? "Failed" : "Not completed"}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Bank transfer history</CardTitle>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nothing decided yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {history.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <strong>{d.user}</strong> · {formatMoney(d.amount, d.currency as CurrencyCode)} · <span className="font-mono">{d.reference}</span>
                  <span className="block text-xs text-muted">
                    {d.decidedBy ?? "—"} · {d.createdAt}
                    {d.reason ? ` · “${d.reason}”` : ""}
                  </span>
                </span>
                {d.credited != null && <span className="font-bold">{formatMoney(d.credited)}</span>}
                <StatusBadge tone={d.status === "credited" ? "success" : "danger"}>{d.status === "credited" ? "Credited" : "Rejected"}</StatusBadge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
