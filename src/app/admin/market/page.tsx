import type { Metadata } from "next";
import Link from "next/link";
import { AdminCancelListing } from "@/components/admin/AdminCancelListing";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { adminMarket } from "@/server/queries/marketplace";
import { can } from "@/server/rbac";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Market" };

export default async function AdminMarketPage() {
  const admin = await requireAdmin("investments.read");
  const [m, cfg] = await Promise.all([adminMarket(), getSettings()]);
  const manage = can(admin.role, "investments.manage");

  return (
    <>
      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        {[
          ["Market", cfg.marketEnabled ? "Open" : "Closed"],
          ["Open listings", String(m.listings.length)],
          ["Traded (latest 50)", formatMoney(m.volume)],
          ["Fees earned (latest 50)", formatMoney(m.feesTotal)],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      <p className="m-0 text-xs text-muted">
        Fee {cfg.marketFeePct}% · prices must be within {cfg.marketBandPct}% of current value · hold {cfg.marketMinHoldDays} days before selling. Change these in <Link href="/admin/settings">Settings</Link>.
      </p>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Open listings</CardTitle>
        {m.listings.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nothing is for sale right now.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {m.listings.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line-soft py-3 text-sm first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="truncate font-semibold">{l.propertyName}</span>
                  <span className="truncate text-xs text-muted">
                    {l.units.toLocaleString("en-US")} units at {formatMoney(l.unitPrice)} · seller {l.sellerEmail} · {l.created}
                  </span>
                </div>
                <span className={l.vsValuePct <= 0 ? "text-xs font-semibold text-success" : "text-xs font-semibold text-warning"}>
                  {l.vsValuePct >= 0 ? "+" : ""}
                  {l.vsValuePct.toFixed(1)}% vs value
                </span>
                {manage && <AdminCancelListing id={l.id} />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-1 p-5">
        <CardTitle className="mb-2">Recent trades</CardTitle>
        {m.trades.length === 0 ? (
          <p className="m-0 text-sm text-muted">No trades yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {m.trades.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-sm first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="truncate font-semibold">
                    {t.units.toLocaleString("en-US")} units of {t.propertyName}
                  </span>
                  <span className="truncate text-xs text-muted">
                    {t.seller} → {t.buyer} · {t.ref} · {t.when}
                  </span>
                </div>
                <span className="font-bold">{formatMoney(t.gross)}</span>
                <span className="text-xs text-muted">fee {formatMoney(t.fee)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
