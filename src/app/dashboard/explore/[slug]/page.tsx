import type { Metadata } from "next";
import { Approx } from "@/components/Approx";
import { displayCurrency } from "@/server/displayCurrency";
import { convertAmount } from "@/server/fx";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FaLocationDot } from "react-icons/fa6";
import { BuyUnitsForm } from "@/components/dashboard/BuyUnitsForm";
import { Card, CardTitle } from "@/components/ui/Card";
import { PropertyImage } from "@/components/ui/ImagePlaceholder";
import { formatMoney } from "@/lib/format";
import { fxRate } from "@/lib/invest";
import { requireUser } from "@/server/auth";
import { fundingBalance, kycOf } from "@/server/queries/dashboard";
import { getMarketProperty } from "@/server/queries/market";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Property" };

export default async function PropertyPage({ params }: PageProps<"/dashboard/explore/[slug]">) {
  const user = await requireUser();
  const { slug } = await params;
  const p = await getMarketProperty(slug);
  if (!p) notFound();
  const [kyc, balance, settings] = await Promise.all([kycOf(user.id), fundingBalance(user.id), getSettings()]);
  const to = await displayCurrency();
  const perUnit = to && to !== p.currency ? await convertAmount(1, p.currency, to) : null;
  const local = to && perUnit ? { code: to, perUnit } : null;
  const open = p.status === "funding" && p.unitsLeft > 0;
  const rate = fxRate(p.currency, settings);

  return (
    <>
      <Link prefetch={false} href="/dashboard/explore" className="w-fit text-sm font-semibold">
        ← All properties
      </Link>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start gap-5">
        <Card className="overflow-hidden">
          <div className="relative h-[260px]">
            <PropertyImage src={p.imageUrl} alt={`${p.name}, ${p.location}`} className="h-full w-full" priority />
          </div>
          <div className="flex flex-col gap-4 p-5">
            <div className="flex flex-col gap-1">
              <h1 className="m-0 text-2xl font-extrabold">{p.name}</h1>
              <span className="flex items-center gap-1.5 text-sm text-muted">
                <FaLocationDot aria-hidden />
                {p.location} · {p.type}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-page" role="progressbar" aria-valuenow={p.fundedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Funding progress">
              <div className="h-full bg-orange" style={{ width: `${p.fundedPct}%` }} />
            </div>
            <div className="flex justify-between text-xs text-muted">
              <span>{p.fundedPct}% funded</span>
              <span>
                {p.unitsLeft.toLocaleString("en-US")} of {p.totalUnits.toLocaleString("en-US")} units left
              </span>
            </div>
            <dl className="m-0 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
              {[
                ["Price per unit", formatMoney(p.unitPrice, p.currency), p.unitPrice],
                ["Minimum", formatMoney(p.minimum, p.currency), p.minimum],
                ["Period", `${p.periodMonths} months`, 0],
                ["Target return", `${p.targetPct}% a year`, 0],
              ].map(([k, v, amt]) => (
                <div key={k} className="flex flex-col gap-0.5">
                  <dt className="text-xs text-muted">{k}</dt>
                  <dd className="m-0 font-bold">
                    {v}
                    {Number(amt) > 0 && <Approx amount={Number(amt)} from={p.currency} className="block text-[11px] font-normal text-muted" />}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="m-0 text-xs leading-relaxed text-muted">Funds are tracked in a transparent ledger.</p>
          </div>
        </Card>

        <Card className="flex flex-col gap-4 p-5">
          <CardTitle>Invest</CardTitle>
          {!open ? (
            <p className="m-0 text-sm text-body">
              {p.status === "opening_soon" ? "Funding for this property hasn't opened yet. Check back soon." : "This property is fully funded or closed, so it can't take new investments."}
            </p>
          ) : kyc.status !== "verified" ? (
            <p className="m-0 text-sm text-body">
              Investing unlocks once your identity is verified. <Link href="/dashboard/profile">Verify now →</Link>
            </p>
          ) : (
            <BuyUnitsForm slug={p.slug} currency={p.currency} unitPrice={p.unitPrice} minimum={p.minimum} unitsLeft={p.unitsLeft} rate={rate} local={local} balance={balance / 100} targetPct={p.targetPct} periodMonths={p.periodMonths} />
          )}
          {open && kyc.status === "verified" && balance < 100 * p.minimum * rate && (
            <p className="m-0 text-xs text-muted">
              Your Funding wallet is below the minimum. <Link href="/dashboard/wallet">Add funds →</Link>
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
