import type { Metadata } from "next";
import Link from "next/link";
import { AdsAdmin } from "@/components/admin/AdsAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { adminAds } from "@/server/ads";
import { proStats } from "@/server/tipspro";

export const metadata: Metadata = { title: "Adverts" };
export const dynamic = "force-dynamic";

export default async function AdminAdsPage() {
  await requireAdmin("content.manage");
  const [ads, pro] = await Promise.all([adminAds(), proStats()]);
  const tiles: [string, string][] = [
    ["Adverts waiting", String(ads.pending.length)],
    ["Adverts live", String(ads.live.length)],
    ["Advert income, 30 days", formatMoney(ads.income30 / 100)],
    ["AI Tips Pro members", String(pro.members)],
    ["Pro income, 30 days", formatMoney(pro.income30 / 100)],
    ["Pro income, all time", formatMoney(pro.incomeAll / 100)],
  ];
  return (
    <>
      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        {tiles.map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>
      <p className="m-0 text-sm text-body">
        Prices for adverts and AI Tips Pro are in <Link href="/admin/settings">Settings → Business</Link>. Both can be switched off in Games → Game controls (Platform).
      </p>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Waiting for approval</CardTitle>
        <p className="m-0 text-xs text-muted">
          Paid already. Approve only adverts you&apos;re happy to show: no betting or gambling sites, loans, crypto or investment schemes, adult content or anything misleading.
          Turning one down refunds the full amount.
        </p>
        <AdsAdmin ads={ads.pending} mode="pending" />
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Live now</CardTitle>
        <AdsAdmin ads={ads.live} mode="live" />
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Finished and turned down</CardTitle>
        <AdsAdmin ads={ads.past} mode="past" />
      </Card>
    </>
  );
}
