import type { Metadata } from "next";
import Link from "next/link";
import { PriceAlerts } from "@/components/dashboard/PriceAlerts";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { ALERT_ASSETS, alertPrices, assetLabel, myAlerts } from "@/server/markets";

export const metadata: Metadata = { title: "Markets & price alerts" };
export const dynamic = "force-dynamic";

export default async function DashboardMarketsPage() {
  const user = await requireUser();
  const [alerts, prices] = await Promise.all([myAlerts(user.id), alertPrices().catch(() => new Map<string, number>())]);
  const shown = alerts.filter((a) => a.status !== "removed");
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Markets & price alerts</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Get told when the dollar, Bitcoin or gold reaches your price. All prices in naira. <Link href="/markets">See today&apos;s rates and the converter →</Link>
        </p>
      </div>
      <PriceAlerts
        assets={ALERT_ASSETS}
        prices={Object.fromEntries(prices)}
        alerts={shown.map((a) => ({
          id: a.$id, label: assetLabel(a.asset), direction: a.direction, target: Number(a.target) / 100, status: a.status,
          when: formatDateTime(a.triggered_at ?? a.created_at), priceAt: a.price_at ? Number(a.price_at) / 100 : null,
        }))}
      />
    </>
  );
}
