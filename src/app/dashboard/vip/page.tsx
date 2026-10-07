import type { Metadata } from "next";
import { FaCrown } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { VIP_LEVELS } from "@/lib/vip";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { vipStatus } from "@/server/vip";

export const metadata: Metadata = { title: "VIP Club" };

export default async function VipPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const s = await vipStatus(user.id, real ? "real" : "demo");

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">VIP Club</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Every ₦100 you stake on a settled bet earns 1 point. More points, a higher level and more cashback every week.</p>
      </div>
      <Card className="flex flex-col gap-4 bg-black p-6 text-white">
        <div className="flex items-center gap-4">
          <span className="grid size-14 place-items-center rounded-2xl bg-orange text-2xl" aria-hidden>
            <FaCrown />
          </span>
          <div className="flex flex-col">
            <span className="text-sm text-gray-300">Your level</span>
            <span className="text-3xl font-extrabold">{s.level.name}</span>
          </div>
          <span className="ml-auto text-right">
            <span className="block text-sm text-gray-300">Points</span>
            <span className="text-2xl font-extrabold tabular-nums">{s.points.toLocaleString("en-US")}</span>
          </span>
        </div>
        {s.next ? (
          <div className="flex flex-col gap-1.5">
            <div className="h-2.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={Math.round(s.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progress to ${s.next.name}`}>
              <div className="h-full rounded-full bg-orange" style={{ width: `${Math.round(s.progress * 100)}%` }} />
            </div>
            <span className="text-xs text-gray-300">
              {(s.next.points - s.points).toLocaleString("en-US")} points to {s.next.name} ({s.next.cashbackPct}% weekly cashback)
            </span>
          </div>
        ) : (
          <span className="text-sm text-gray-300">You&apos;re at the top level.</span>
        )}
        {real && (
          <span className="text-sm text-gray-200">
            Last week&apos;s net loss: {formatMoney(s.lastWeekLoss / 100)} · cashback {s.level.cashbackPct}% = <strong>{formatMoney(s.lastWeekCashback / 100)}</strong>, paid into your Reward wallet.
          </span>
        )}
        {!real && <span className="text-xs text-gray-400">Points are counted on demo bets for now. Cashback is paid on real-money bets.</span>}
      </Card>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>Levels</CardTitle>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3 p-0">
          {VIP_LEVELS.map((l) => (
            <li key={l.name} className={`flex flex-col gap-1 rounded-lg border p-4 ${l.name === s.level.name ? "border-orange bg-orange-tint" : "border-line bg-field"}`}>
              <span className="font-extrabold">{l.name}</span>
              <span className="text-xs text-muted">{l.points.toLocaleString("en-US")}+ points</span>
              {l.perks.map((p) => (
                <span key={p} className="text-sm">
                  {p}
                </span>
              ))}
            </li>
          ))}
        </ul>
        <p className="m-0 text-xs text-muted">Weekly cashback is a share of your real-money net loss (stakes less winnings) on bets settled Monday to Sunday, paid the following week.</p>
      </Card>
    </>
  );
}
