import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AdvertisePanel } from "@/components/dashboard/AdvertisePanel";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireUser } from "@/server/auth";
import { AD_SLOTS, freeSpots, MAX_WEEKS, myAds, type AdSlotKey } from "@/server/ads";
import { realBalance } from "@/server/betting";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Advertise" };
export const dynamic = "force-dynamic";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });
const STATUS = { pending: ["Waiting for approval", "bg-orange-tint text-orange"], live: ["Live", "bg-success-tint text-success"], ended: ["Ended", "bg-field text-body"], rejected: ["Not accepted (refunded)", "bg-danger-tint text-danger"] } as const;

export default async function AdvertisePage() {
  const user = await requireUser();
  if (await gameOff("advertise")) redirect("/dashboard");
  const [cfg, free, ads, balance] = await Promise.all([getSettings(), freeSpots(), myAds(user.id), realBalance(user.id)]);
  const slots = (Object.keys(AD_SLOTS) as AdSlotKey[]).map((k) => ({ key: k, name: AD_SLOTS[k].name, weekPrice: cfg[AD_SLOTS[k].priceKey] * 100, free: free[k] }));
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Advertise on Wealthora</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Put your business in front of football fans across Nigeria: a banner on our home page, match pages or AI Tips page, paid weekly from your wallet. You see how many
          people click it.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Book an advert</CardTitle>
          <AdvertisePanel slots={slots} balance={balance} maxWeeks={MAX_WEEKS} />
        </Card>
        <Card className="flex flex-col gap-3 self-start p-5">
          <CardTitle>Your adverts</CardTitle>
          {ads.length === 0 ? (
            <p className="m-0 text-sm text-muted">Your adverts and their clicks will show here.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {ads.map((a) => (
                <li key={a.id} className="flex flex-col gap-1.5 rounded-lg border border-line p-3 text-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element -- uploaded banner */}
                  <img src={a.image} alt="" className="max-h-24 w-full rounded object-cover" />
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong>{a.business}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS[a.status][1]}`}>{STATUS[a.status][0]}</span>
                  </span>
                  <span className="text-xs text-muted">
                    {a.slotName} · {a.weeks} week{a.weeks === 1 ? "" : "s"} · {naira(a.price)}
                    {a.startsAt && a.endsAt ? ` · ${date(a.startsAt)} to ${date(a.endsAt)}` : ""}
                  </span>
                  {(a.status === "live" || a.status === "ended") && <span className="text-xs font-bold">{a.clicks.toLocaleString("en-US")} click{a.clicks === 1 ? "" : "s"}</span>}
                  {a.note && <span className="text-xs text-body">Note from us: {a.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
