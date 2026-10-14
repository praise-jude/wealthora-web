import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TipMarket } from "@/components/dashboard/TipMarket";
import { pickLabel } from "@/lib/betting";
import { clockNow } from "@/lib/virtual";
import { get } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { listOpenFixtures } from "@/server/betting";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { myPurchases, mySlips, openTips, recentResults, tipPicks } from "@/server/tipmarket";

export const metadata: Metadata = { title: "Tip Marketplace" };
export const dynamic = "force-dynamic";

/** Markets a tipster can sell: the result, double chance, 2.5 goals and both teams to score. */
const SELLABLE = ["1x2", "dc", "ou25", "btts"];

export default async function TipMarketPage() {
  const user = await requireUser();
  if (await gameOff("tipmarket")) redirect("/dashboard");
  const [tips, owned, me, cfg, results] = await Promise.all([openTips(), myPurchases(user.id), get<{ tipster: boolean | null }>("users", user.id), getSettings(), recentResults(10).catch(() => [])]);
  const isTipster = Boolean(me?.tipster);
  const [slips, fixtures] = await Promise.all([isTipster ? mySlips(user.id) : Promise.resolve({ tips: [], earned: 0 }), isTipster ? listOpenFixtures().catch(() => []) : Promise.resolve([])]);
  // Picks for slips this member owns or wrote (shown in place of the Buy button).
  const ownLegs: Record<string, Awaited<ReturnType<typeof tipPicks>> & object> = {};
  for (const t of tips) if (owned.includes(t.id) || t.tipsterId === user.id) {
    const legs = await tipPicks(t.id, user.id);
    if (legs) ownLegs[t.id] = legs;
  }
  const now = clockNow();
  const options = fixtures
    .filter((f) => !f.live && Date.parse(f.startsAt) > now + 10 * 60_000)
    .slice(0, 80)
    .map((f) => ({
      id: f.id, match: `${f.home} v ${f.away}`, league: f.league, startsAt: f.startsAt,
      picks: Object.entries(f.prices)
        .filter(([k, p]) => p.status === "open" && SELLABLE.includes(k.split(":")[0]!))
        .map(([k, p]) => ({ selectionId: p.id, label: pickLabel(k.split(":")[0]!, k.split(":")[1]!, f.home, f.away, f.sport), odds: p.odds })),
    }))
    .filter((f) => f.picks.length);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Tip Marketplace</h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Buy slips from tipsters with a public, graded record, or sell your own and earn {100 - cfg.tipMarketCutPct}% of every sale. Picks are predictions, not guarantees. 18+.
        </p>
      </div>
      <TipMarket tips={tips} owned={owned} ownLegs={ownLegs} isTipster={isTipster} fixtures={options} mine={slips.tips} earned={slips.earned} results={results} cutPct={cfg.tipMarketCutPct} />
    </>
  );
}
