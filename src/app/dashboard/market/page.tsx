import type { Metadata } from "next";
import Link from "next/link";
import { BuyListingForm, CancelListingButton } from "@/components/dashboard/MarketForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { PropertyImage } from "@/components/ui/ImagePlaceholder";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { myListings, myTrades, openListings } from "@/server/queries/marketplace";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Market" };

export default async function MarketPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  const [open, mine, trades] = await Promise.all([openListings(user.id), myListings(user.id), myTrades(user.id)]);
  const others = open.filter((l) => !l.mine);
  const myOpen = mine.filter((l) => l.status === "open");
  const feeNote = cfg.marketFeePct > 0 ? `The seller pays a ${cfg.marketFeePct}% fee on the sale; you pay the price shown.` : "";

  return (
    <>
      <h1 className="m-0 text-2xl font-extrabold">Market</h1>
      <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
        Buy units from other members, or sell units you hold. A sale is settled in one step: the buyer is charged, the seller is paid and the units change hands together, or nothing happens at all.
      </p>
      {!cfg.marketEnabled && <Card className="p-5 text-sm text-body">The market is closed for now. Your units and balances are safe.</Card>}

      {cfg.marketEnabled && (
        <>
          <section aria-label="For sale" className="flex flex-col gap-3">
            <h2 className="m-0 text-lg font-extrabold">For sale ({others.length})</h2>
            {others.length === 0 ? (
              <Card className="p-6 text-sm text-muted">Nothing is for sale right now. Check back soon, or list your own units from <Link href="/dashboard/investments">My investments</Link>.</Card>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,330px),1fr))] gap-4">
                {others.map((l) => (
                  <Card key={l.id} className="flex flex-col overflow-hidden">
                    <div className="relative h-36">
                      <PropertyImage src={l.imageUrl} alt={`${l.propertyName}, ${l.location}`} className="h-full w-full" />
                    </div>
                    <div className="flex flex-col gap-3 p-4">
                      <div className="flex flex-col gap-0.5">
                        <h3 className="m-0 text-base font-bold">{l.propertyName}</h3>
                        <span className="text-xs text-muted">
                          {l.location} · sold by {l.seller}
                        </span>
                      </div>
                      <dl className="m-0 grid grid-cols-3 gap-2 text-sm">
                        <div>
                          <dt className="text-xs text-muted">Units</dt>
                          <dd className="m-0 font-bold">{l.units.toLocaleString("en-US")}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted">Price each</dt>
                          <dd className="m-0 font-bold">{formatMoney(l.unitPrice)}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted">Current value</dt>
                          <dd className="m-0 font-bold">{formatMoney(l.unitValue)}</dd>
                        </div>
                      </dl>
                      <span className={l.vsValuePct <= 0 ? "text-xs font-semibold text-success" : "text-xs font-semibold text-warning"}>
                        {l.vsValuePct === 0 ? "Priced at current value" : `${Math.abs(l.vsValuePct).toFixed(1)}% ${l.vsValuePct < 0 ? "below" : "above"} current value`}
                      </span>
                      <BuyListingForm id={l.id} unitsLeft={l.units} unitPrice={l.unitPrice} feeNote={feeNote} />
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          <Card className="flex flex-col gap-1 p-5">
            <CardTitle className="mb-2">Your listings</CardTitle>
            {mine.length === 0 ? (
              <p className="m-0 text-sm text-muted">
                You haven&apos;t listed anything. Open <Link href="/dashboard/investments">My investments</Link> and choose Sell units on a holding.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {mine.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-3 text-sm first:border-t-0">
                    <div className="flex min-w-0 flex-1 basis-52 flex-col">
                      <span className="truncate font-semibold">{l.propertyName}</span>
                      <span className="text-xs text-muted">
                        {l.units.toLocaleString("en-US")} of {l.initialUnits.toLocaleString("en-US")} units left · {formatMoney(l.unitPrice)} each · {l.created}
                      </span>
                    </div>
                    <StatusBadge tone={l.status === "open" ? "success" : l.status === "sold" ? "info" : "neutral"}>{l.status === "open" ? "For sale" : l.status === "sold" ? "Sold" : "Taken down"}</StatusBadge>
                    {l.status === "open" && <CancelListingButton id={l.id} />}
                  </li>
                ))}
              </ul>
            )}
            {myOpen.length > 0 && <p className="m-0 mt-2 text-xs text-muted">Units on offer are reserved until they sell or you take the listing down.</p>}
          </Card>
        </>
      )}

      {trades.length > 0 && (
        <Card className="flex flex-col gap-1 p-5">
          <CardTitle className="mb-2">Your recent trades</CardTitle>
          <ul className="m-0 list-none p-0">
            {trades.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-sm first:border-t-0">
                <span className="min-w-0 flex-1 basis-52 truncate font-semibold">
                  {t.side === "bought" ? "Bought" : "Sold"} {t.units.toLocaleString("en-US")} units of {t.propertyName}
                </span>
                <span className="text-xs text-muted">
                  {t.ref} · {t.when}
                </span>
                <span className="font-bold">{formatMoney(t.gross)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
