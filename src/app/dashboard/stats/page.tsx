import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatOdds } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { myStats } from "@/server/stats";
import { myReports, type WeekReport } from "@/server/betreport";
import Link from "next/link";

export const metadata: Metadata = { title: "My stats" };
const ngn = (kobo: number) => formatMoney(kobo / 100);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });

/** One week of real-money play: totals, net result and where the money went. */
function Week({ title, r }: { title: string; r: WeekReport }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-line p-4">
      <span className="flex flex-wrap items-baseline justify-between gap-2">
        <strong>{title}</strong>
        <span className="text-xs text-muted">
          {day(r.from)} – {day(new Date(Date.parse(r.to) - 1).toISOString())}
        </span>
      </span>
      {r.plays === 0 ? (
        <span className="text-sm text-muted">No real-money play.</span>
      ) : (
        <>
          <span className={`text-2xl font-extrabold tabular-nums ${r.net >= 0 ? "text-success" : "text-danger"}`}>
            {r.net >= 0 ? "+" : "−"}
            {ngn(Math.abs(r.net))}
          </span>
          <dl className="m-0 grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            <dt className="text-muted">Staked</dt>
            <dd className="m-0 text-right tabular-nums">{ngn(r.staked)}</dd>
            <dt className="text-muted">Paid back</dt>
            <dd className="m-0 text-right tabular-nums">{ngn(r.returned)}</dd>
            <dt className="text-muted">Plays · days played</dt>
            <dd className="m-0 text-right tabular-nums">
              {r.plays} · {r.days}
            </dd>
            {r.bestWin > 0 && (
              <>
                <dt className="text-muted">Best win</dt>
                <dd className="m-0 text-right tabular-nums">{ngn(r.bestWin)}</dd>
              </>
            )}
            <dt className="text-muted">Deposited · withdrawn</dt>
            <dd className="m-0 text-right tabular-nums">
              {ngn(r.deposits)} · {ngn(r.withdrawn)}
            </dd>
          </dl>
          <table className="w-full text-xs">
            <thead>
              <tr className="text-muted">
                <th className="py-1 text-left font-semibold">Where</th>
                <th className="py-1 text-right font-semibold">Staked</th>
                <th className="py-1 text-right font-semibold">Back</th>
              </tr>
            </thead>
            <tbody>
              {r.products.map((p) => (
                <tr key={p.key} className="border-t border-line">
                  <td className="py-1">{p.name}</td>
                  <td className="py-1 text-right tabular-nums">{ngn(p.staked)}</td>
                  <td className="py-1 text-right tabular-nums">{ngn(p.returned)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}

export default async function StatsPage() {
  const user = await requireUser();
  const real = (await getSettings()).realBetting;
  const [s, reports] = await Promise.all([myStats(user.id, real ? "real" : "demo"), myReports(user.id)]);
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
      <Card className="flex flex-col gap-3 p-5">
        <CardTitle>My betting report</CardTitle>
        <p className="m-0 text-sm text-body">Every real-money bet and game, week by week (weeks start Monday). A summary of last week lands in your notifications every Monday.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <Week title="This week so far" r={reports.thisWeek} />
          <Week title="Last week" r={reports.lastWeek} />
        </div>
        {reports.lastWeek.net < 0 && reports.thisWeek.net < 0 && (
          <p className="m-0 rounded-md bg-orange-tint px-3 py-2 text-sm">
            You&apos;re down two weeks running. Take a break or set a limit: <Link href="/dashboard/limits" prefetch={false}>Safer Gambling →</Link>
          </p>
        )}
      </Card>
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
