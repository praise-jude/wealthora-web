import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SellUnitsForm } from "@/components/dashboard/MarketForms";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/server/auth";
import { kycOf } from "@/server/queries/dashboard";
import { sellable } from "@/server/queries/marketplace";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Sell units" };

export default async function SellPage({ params }: PageProps<"/dashboard/market/sell/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const [h, cfg, kyc] = await Promise.all([sellable(user.id, id), getSettings(), kycOf(user.id)]);
  if (!h) notFound();

  return (
    <>
      <Link prefetch={false} href="/dashboard/investments" className="w-fit text-sm font-semibold">
        ← My investments
      </Link>
      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Sell units of {h.propertyName}</CardTitle>
        <p className="m-0 text-sm text-muted">
          {h.location} · you hold {h.units.toLocaleString("en-US")} units, {h.free.toLocaleString("en-US")} of them free to sell
        </p>
        {!cfg.marketEnabled ? (
          <p className="m-0 text-sm text-body">The market is closed right now.</p>
        ) : kyc.status !== "verified" ? (
          <p className="m-0 text-sm text-body">
            Selling unlocks once your identity is verified. <Link href="/dashboard/profile">Verify now →</Link>
          </p>
        ) : h.free < 1 ? (
          <p className="m-0 text-sm text-body">All your units in this holding are already listed. Take a listing down on the Market page to change it.</p>
        ) : (
          <SellUnitsForm investmentId={h.id} free={h.free} unitValue={h.unitValue} bandPct={cfg.marketBandPct} feePct={cfg.marketFeePct} />
        )}
      </Card>
    </>
  );
}
