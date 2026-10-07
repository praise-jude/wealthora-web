import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatOdds } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { myStats } from "@/server/stats";

export const metadata: Metadata = { title: "My stats" };
const ngn = (kobo: number) => formatMoney(kobo / 100);

export default async function StatsPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const s = await myStats(user.id, real ? "real" : "demo");
  const profit = s.total.returned - s.total.staked;
  const tiles: [string, string][] = [
    ["Settled bets", String(s.total.bets)],
    ["Win rate", s.total.bets ? `${Math.round((s.total.wins / s.total.bets) * 100)}%` : "–"],
    ["Profit / loss", `${profit >= 0 ? "+" : "−"}${ngn(Math.abs(profit))}`],
    ["Biggest win", s.biggestWin ? ngn(s.biggestWin) : "–"],
    ["Best odds won", s.bestOddsWon ? formatOdds(s.bestOddsWon) : "–"],
    ["Longest winning run", `${s.longestStreak} bet${s.longestStreak === 1 ? "" : "s"}`],
  ];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">My stats</h1>
        <p className="m-0 text-sm text-body">Your settled bets{real ? "" : " (demo money while real betting is off)"}. Stakes paid with free bets count as zero.</p>
      </div>
      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">
        {tiles.map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className={`text-xl font-extrabold tabular-nums ${k === "Profit / loss" ? (profit >= 0 ? "text-success" : "text-danger") : ""}`}>{v}</span>
          </Card>
        ))}
      </section>
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>By kind of bet</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted">
                {["", "Bets", "Won", "Staked", "Returned", "Profit / loss"].map((h) => (
                  <th key={h} className="border-b border-line px-2 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...s.groups, s.total].map((g) => {
                const p = g.returned - g.staked;
                return (
                  <tr key={g.label} className={`border-b border-line-soft ${g.label === "All bets" ? "font-bold" : ""}`}>
                    <td className="px-2 py-2">{g.label}</td>
                    <td className="px-2 py-2">{g.bets}</td>
                    <td className="px-2 py-2">{g.wins}</td>
                    <td className="px-2 py-2">{ngn(g.staked)}</td>
                    <td className="px-2 py-2">{ngn(g.returned)}</td>
                    <td className={`px-2 py-2 ${p >= 0 ? "text-success" : "text-danger"}`}>
                      {p >= 0 ? "+" : "−"}
                      {ngn(Math.abs(p))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="m-0 text-xs text-muted">Betting should be fun. If you&apos;re chasing losses, set limits or take a break under Safer Gambling.</p>
    </>
  );
}
