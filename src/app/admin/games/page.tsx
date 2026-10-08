import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardTitle } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatMult } from "@/lib/games";
import { formatDateTime, formatMoney } from "@/lib/format";
import { clockNow } from "@/lib/virtual";
import { requireAdmin } from "@/server/auth";
import { bigWins, gamesReport, jackpotAmount, promoCosts } from "@/server/extras";
import { getSettings } from "@/server/settings";
import { GameControlsForm } from "@/components/admin/GameControlsForm";
import { getGameControls } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Games" };
export const dynamic = "force-dynamic";

const money = (kobo: number) => formatMoney(kobo / 100);
const NAMES: Record<string, string> = {
  dice: "Dice", plinko: "Plinko", wheel: "Wheel", mines: "Mines", keno: "Keno", slots: "Slots", race: "Horse Racing", coin: "Heads or Tails", roulette: "Roulette",
  hilo: "Hi-Lo", blackjack: "Blackjack", baccarat: "Baccarat", scratch: "Scratch Card", penalty: "Penalty Shootout", rocket: "Rocket", lucky6: "Lucky 6", poker: "Video Poker", whot: "Naija Whot!", greyhounds: "Virtual Greyhounds", horses: "Virtual Horse Racing", cup: "Virtual Nations Cup", keno80: "Keno 80", dragon: "Dragon Tiger", livewheel: "Live Wheel", jet: "Jet", danfo: "Danfo Rush", ludo: "Ludo Race", ayo: "Ayo Showdown", specials: "Specials", tennis: "Virtual Tennis", boxing: "Virtual Boxing", instant: "Instant Virtuals", lotto90: "Lotto 5/90",
  basketball: "Virtual Basketball", virtual: "Virtual Football", sports: "Sports", jackpot: "Jackpot",
};
const COSTS: Record<string, string> = { jackpot_win: "Jackpots paid", tournament_prize: "Tournament and race prizes", referral_games: "Referral games share" };

/** How each game is doing for the house: stakes, payouts, margin and players, with the biggest recent wins. */
export default async function AdminGamesPage({ searchParams }: PageProps<"/admin/games">) {
  await requireAdmin("sportsbook.manage");
  const sp = await searchParams;
  const days = sp.days === "1" ? 1 : sp.days === "30" ? 30 : 7;
  const since = clockNow() - days * 86_400_000;
  const cfg = await getSettings();
  const [rows, costs, jackpot, wins] = await Promise.all([gamesReport(since), promoCosts(since), jackpotAmount(cfg.jackpotSeed * 100), bigWins(15, 10_000_00)]);
  const [controls, week] = await Promise.all([getGameControls(), days === 7 ? Promise.resolve(rows) : gamesReport(clockNow() - 7 * 86_400_000)]);
  // Report names to game-control keys (the report calls Virtual Greyhounds "greyhounds").
  const stats = Object.fromEntries(week.map((r) => [r.game === "greyhounds" ? "dogs" : r.game, { staked: r.staked, paid: r.paid }]));
  const staked = rows.reduce((s, r) => s + r.staked, 0), paid = rows.reduce((s, r) => s + r.paid, 0);
  const extra = costs.reduce((s, c) => s + c.amount, 0);

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <CardTitle>Games</CardTitle>
        <div className="flex gap-2" role="group" aria-label="Period">
          {[1, 7, 30].map((d) => (
            <Link
              key={d}
              prefetch={false}
              href={`/admin/games?days=${d}`}
              aria-current={days === d ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", days === d ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {d === 1 ? "Today" : `${d} days`}
            </Link>
          ))}
        </div>
      </Card>

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        {[
          ["Staked", money(staked)],
          ["Paid to players", money(paid)],
          ["Games profit", money(staked - paid)],
          ["Promotions paid", money(extra)],
          ["Net after promotions", money(staked - paid - extra)],
          ["Jackpot now", jackpot ? money(jackpot) : "Off"],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[20px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>

      <Card id="controls" className="flex flex-col gap-3 p-5">
        <CardTitle>Game controls</CardTitle>
        <GameControlsForm controls={controls} siteMax={cfg.maxStake * 100} stats={stats} />
      </Card>

      <Card className="flex flex-col p-5">
        <CardTitle className="mb-2">By game</CardTitle>
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No games played in this period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 font-semibold">Game</th>
                  <th className="py-2 text-right font-semibold">Plays</th>
                  <th className="py-2 text-right font-semibold">Players</th>
                  <th className="py-2 text-right font-semibold">Staked</th>
                  <th className="py-2 text-right font-semibold">Paid</th>
                  <th className="py-2 text-right font-semibold">House</th>
                  <th className="py-2 text-right font-semibold">Margin</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const house = r.staked - r.paid;
                  return (
                    <tr key={r.game} className="border-t border-line-soft">
                      <td className="py-2 font-semibold">{NAMES[r.game] ?? r.game}</td>
                      <td className="py-2 text-right tabular-nums">{r.plays.toLocaleString("en-US")}</td>
                      <td className="py-2 text-right tabular-nums">{r.players.toLocaleString("en-US")}</td>
                      <td className="py-2 text-right tabular-nums">{money(r.staked)}</td>
                      <td className="py-2 text-right tabular-nums">{money(r.paid)}</td>
                      <td className={cn("py-2 text-right font-bold tabular-nums", house < 0 ? "text-danger" : "text-success")}>{money(house)}</td>
                      <td className="py-2 text-right tabular-nums text-muted">{r.staked ? `${((house / r.staked) * 100).toFixed(1)}%` : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="m-0 mt-3 text-xs text-muted">
          Over many plays each game keeps about 3% of stakes (virtual sports about 8%). Short periods swing either way; a game far below that over weeks is worth a look.
          Open bets count as staked and not yet paid.
        </p>
      </Card>

      {costs.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Promotions paid</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {costs.map((c) => (
              <li key={c.kind} className="flex justify-between">
                <span>{COSTS[c.kind] ?? c.kind}</span>
                <strong>{money(c.amount)}</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>Biggest wins (₦10,000 or more, last 7 days)</CardTitle>
        {wins.length === 0 ? (
          <p className="m-0 text-sm text-muted">None yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
            {wins.map((w, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 border-t border-line-soft py-1.5 first:border-t-0">
                <span>
                  <strong>{w.name}</strong> · {NAMES[w.game] ?? w.game}
                  {w.mult && !["virtual", "sports", "basketball"].includes(w.game) ? ` · ${formatMult(w.mult)}` : ""}
                </span>
                <span className="flex gap-3">
                  <strong className="text-success">{money(w.amount)}</strong>
                  <span className="text-xs text-muted">{formatDateTime(w.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
