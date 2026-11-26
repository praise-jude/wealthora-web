import type { Metadata } from "next";
import { BankAccountsAdmin } from "@/components/admin/BankAccountsAdmin";
import { BankDepositsTable } from "@/components/admin/BankDepositsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { GATEWAY_NAMES, gatewayStatus, type Gateway } from "@/server/gateways";
import { listBankAccounts, listBankDeposits, listPairings } from "@/server/queries/bank";
import { listCardPayments } from "@/server/queries/cards";

export const metadata: Metadata = { title: "Payments" };

const SETUP: Record<Gateway, string> = {
  paystack: "Add PAYSTACK_SECRET_KEY in the server settings. Webhook: /api/webhooks/paystack on your site.",
  flutterwave: "Add FLW_SECRET_KEY and FLW_SECRET_HASH in the server settings. In Flutterwave → Settings → Webhooks set /api/webhooks/flutterwave on your site and the same secret hash.",
  korapay: "Add KORAPAY_SECRET_KEY in the server settings. The webhook address is sent with each payment automatically.",
  monnify: "Add MONNIFY_API_KEY, MONNIFY_SECRET_KEY and MONNIFY_CONTRACT in the server settings. In Monnify → Developer → Webhook URLs set /api/webhooks/monnify on your site.",
};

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
      <BankDepositsTable rows={open} threshold={(await getSettings()).withdrawalThreshold} />
      <BankAccountsAdmin accounts={accounts} pairings={pairings} />

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Online payments</CardTitle>
        <ul className="m-0 mb-2 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-2 p-0">
          {gatewayStatus().map((g) => (
            <li key={g.id} className="flex flex-col gap-1 rounded-lg border border-line bg-field px-3 py-2.5 text-xs">
              <span className="flex items-center justify-between gap-2">
                <strong className="text-sm">{g.name}</strong>
                <StatusBadge tone={g.connected ? "success" : "warning"}>{g.connected ? "Connected" : "Not connected"}</StatusBadge>
              </span>
              {!g.connected && <span className="leading-relaxed text-muted">{SETUP[g.id]}</span>}
            </li>
          ))}
        </ul>
        <p className="m-0 mb-1 text-xs leading-relaxed text-muted">
          Money paid through a gateway settles into the company bank account you set in that gateway&apos;s own dashboard. Members choose between the connected ones; each payment is credited only after the gateway confirms the exact amount.
        </p>
        {cards.length === 0 ? (
          <p className="m-0 text-sm text-muted">No online payments yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {cards.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <strong>{c.user}</strong> · <span className="font-mono">{c.reference}</span>
                  <span className="block text-xs text-muted">
                    {c.createdAt} · {GATEWAY_NAMES[c.provider as Gateway] ?? c.provider}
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
