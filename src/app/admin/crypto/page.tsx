import type { Metadata } from "next";
import { CryptoDepositsTable } from "@/components/admin/CryptoDepositsTable";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cryptoAssets } from "@/lib/crypto";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";
import { listCryptoDeposits } from "@/server/queries/deposits";

export const metadata: Metadata = { title: "Crypto" };

export default async function AdminCryptoPage() {
  const admin = await requireAdmin("deposits.review");
  const [open, history] = await Promise.all([listCryptoDeposits(admin, { open: true, limit: 200 }), listCryptoDeposits(admin, { decided: true, limit: 100 })]);
  const assets = cryptoAssets();

  return (
    <>
      <CryptoDepositsTable rows={open} threshold={SECOND_APPROVER_THRESHOLD} canDecide />

      <Card className="flex flex-col gap-2.5 p-5">
        <CardTitle>Company deposit wallets</CardTitle>
        <p className="m-0 text-xs text-muted">Checksum-verified. Customers are shown only these addresses. Change them with the CRYPTO_*_ADDRESS settings, then run npm run verify-addresses.</p>
        <ul className="m-0 list-none p-0">
          {assets.map((a) => (
            <li key={a.id} className="flex flex-col gap-0.5 border-t border-line-soft py-2.5 text-[13px]">
              <span className="font-semibold">
                {a.name} <span className="font-normal text-muted">· {a.network}</span>
              </span>
              <span className="break-all font-mono text-xs text-body">{a.address}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="flex flex-col gap-1.5 p-5">
        <CardTitle className="mb-2">Decision history</CardTitle>
        {history.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nothing decided yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {history.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-[13px]">
                <span className="min-w-0 flex-1">
                  <strong>{d.user}</strong> · {d.amountText} {d.assetLabel}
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
