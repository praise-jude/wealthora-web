import type { Metadata } from "next";
import { BattleTable } from "@/components/BattleTable";
import { ButtonLink } from "@/components/ui/Button";
import { TelegramJoin } from "@/components/TelegramJoin";
import { formatMoney } from "@/lib/format";
import { site } from "@/lib/site";
import { ttl } from "@/server/appwrite";
import { battleTable, battleWeek, PICKS_PER_DAY } from "@/server/battle";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { weekKey, weekStart } from "@/lib/vip";
import { clockNow } from "@/lib/virtual";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Tipster Battle: free weekly football tipping contest",
  description: `Think you know football? Post free picks every day on ${site.name}, climb the weekly table and win airtime. No money staked.`,
  alternates: { canonical: `${site.url}/battle` },
};

export default async function PublicBattlePage() {
  const off = await gameOff("battle");
  const now = clockNow();
  const [cfg, table, last] = off
    ? [await getSettings(), [], []]
    : await Promise.all([getSettings(), ttl("battleNow", 60_000, () => battleTable(battleWeek(now))), ttl("battleLast", 600_000, () => battleTable(weekKey(weekStart(now) - 7 * 86_400_000)))]);
  const champ = last.find((r) => r.picks >= 5);

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[820px] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <span className="w-fit rounded-full bg-orange-tint px-3 py-1 text-xs font-bold uppercase tracking-wide text-orange">Free to play</span>
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Tipster Battle</h1>
          <p className="m-0 text-body">
            Post up to {PICKS_PER_DAY} free picks a day on real matches. Winning picks score more the bigger the odds; losing picks cost 10 points. The top tipster each week
            {cfg.battlePrize > 0 ? <> wins <strong className="text-orange">{formatMoney(cfg.battlePrize)} airtime</strong></> : " takes the crown"}. No money staked, ever.
          </p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/battle" shape="lg">
              Make my picks
            </ButtonLink>
            <ButtonLink href="/tips" shape="lg" variant="outline">
              See today&apos;s AI Tips
            </ButtonLink>
          </div>
        </div>
        {off ? (
          <p className="m-0 rounded-xl border border-line bg-card p-6 text-body">The Tipster Battle is taking a break. Check back soon.</p>
        ) : (
          <>
            {champ && (
              <p className="m-0 rounded-xl border border-orange bg-card p-4 text-sm">
                🏆 Last week&apos;s champion: <strong>{champ.name}</strong> with {champ.points} points ({champ.won}/{champ.picks} won).
              </p>
            )}
            <div className="flex flex-col gap-2">
              <h2 className="m-0 text-xl font-extrabold">This week&apos;s table</h2>
              <BattleTable rows={table} />
            </div>
          </>
        )}
        <TelegramJoin compact />
        <p className="m-0 text-xs text-muted">A winning pick scores (odds − 1) × 10 points; at least 5 graded picks to win the week. Names are shortened for privacy. 18+.</p>
      </div>
    </section>
  );
}
