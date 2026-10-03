import type { Metadata } from "next";
import { CryptoDepositsTable } from "@/components/admin/CryptoDepositsTable";
import { CryptoWalletsAdmin } from "@/components/admin/CryptoWalletsAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";
import { listCryptoWallets, listCryptoPairings } from "@/server/queries/cryptoWallets";
import { listCryptoDeposits } from "@/server/queries/deposits";

export const metadata: Metadata = { title: "Crypto" };

export default async function AdminCryptoPage() {
  const admin = await requireAdmin("deposits.review");
  const [open, history, wallets, pairings] = await Promise.all([
    listCryptoDeposits(admin, { open: true, limit: 200 }),
    listCryptoDeposits(admin, { decided: true, limit: 100 }),
    listCryptoWallets(),
    listCryptoPairings(40),
  ]);

  return (
    <>
      <CryptoDepositsTable rows={open} threshold={SECOND_APPROVER_THRESHOLD} canDecide />

      <CryptoWalletsAdmin wallets={wallets} pairings={pairings} />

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
