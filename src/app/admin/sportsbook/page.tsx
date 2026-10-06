import type { Metadata } from "next";
import { FixtureControls, NewFixtureForm } from "@/components/admin/SportsbookAdmin";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { requireAdmin } from "@/server/auth";
import { formatOdds, K, mainMarket, marketsIn, outcomesOf } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { listFixturesAdmin, realExposure } from "@/server/betting";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Sportsbook" };

const badge: Record<string, [Tone, string]> = {
  open: ["success", "Taking bets"],
  closed: ["warning", "Betting stopped"],
  settled: ["neutral", "Settled"],
  void: ["danger", "Cancelled"],
};

export default async function AdminSportsbookPage() {
  await requireAdmin("sportsbook.manage");
  const [rows, exposure, settings] = await Promise.all([listFixturesAdmin(), realExposure(), getSettings()]);
  const waiting = rows.filter((r) => (r.status === "open" || r.status === "closed") && r.started && !r.liveOpen).length;
  const liveCount = rows.filter((r) => (r.status === "open" || r.status === "closed") && r.liveOpen).length;

  return (
    <>
      <Card className="flex flex-col gap-1 p-5">
        <h2 className="m-0 text-lg font-extrabold">
          {rows.length} fixture{rows.length === 1 ? "" : "s"}
        </h2>
        <p className="m-0 text-sm text-muted">
          {waiting > 0 ? `${waiting} kicked off and waiting for a result.` : "No fixtures are waiting for a result."}{" "}
          {liveCount > 0 && `${liveCount} live right now: keep watching and enter every goal. `}
          {settings.realBetting ? "Members are betting with REAL money." : "Members are betting with demo money only (switch real money on in Settings)."}{" "}
          {exposure.bets > 0 && `Open real-money bets: ${exposure.bets}, staked ${formatMoney(exposure.staked / K)}, you owe up to ${formatMoney(exposure.potential / K)} if they all win.`}
        </p>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Add a fixture</CardTitle>
        <NewFixtureForm />
      </Card>

      <Card className="flex flex-col p-5">
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No fixtures yet. Add the first one above.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((r) => {
              const live = r.status === "open" || r.status === "closed";
              const [tone, text] =
                live && r.liveOpen
                  ? ([r.status === "open" ? "danger" : "warning", r.status === "open" ? "LIVE · taking bets" : "LIVE · betting paused"] as [Tone, string])
                  : live && r.started
                    ? (["warning", "Waiting for result"] as [Tone, string])
                    : (badge[r.status] ?? ["neutral", r.status]);
              return (
                <li key={r.id} className="flex flex-col gap-3 border-t border-line-soft py-4 first:border-t-0">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                      <span className="text-sm font-bold">
                        {r.home} v {r.away}
                        {r.status === "settled" && ` · ${r.homeScore}–${r.awayScore}`}
                        {live && r.started && r.liveHome !== null && r.liveAway !== null && ` · ${r.liveHome}–${r.liveAway}${r.liveNote ? ` (${r.liveNote})` : ""}`}
                      </span>
                      <span className="text-xs text-muted">
                        {r.sport} · {r.league} · {formatDateTime(r.startsAt)}
                      </span>
                    </div>
                    <span className="text-xs text-muted">
                      {outcomesOf(mainMarket(r.sport), r.sport).map((o) => `${o.label} ${r.prices[`${mainMarket(r.sport)}:${o.key}`] ? formatOdds(r.prices[`${mainMarket(r.sport)}:${o.key}`]!.odds) : "–"}`).join(" · ")}
                      {marketsIn(Object.keys(r.prices)).length > 1 && ` · ${marketsIn(Object.keys(r.prices)).length} markets`}
                    </span>
                    <span className="text-xs text-muted">
                      {r.openLegs} open pick{r.openLegs === 1 ? "" : "s"}
                    </span>
                    {live && r.inPlay && !r.started && <StatusBadge tone="info">Live betting allowed</StatusBadge>}
                    <StatusBadge tone={tone}>{text}</StatusBadge>
                  </div>
                  <FixtureControls
                    id={r.id} sport={r.sport} status={r.status} started={r.started} openLegs={r.openLegs} prices={r.prices}
                    inPlay={r.inPlay} liveOpen={r.liveOpen} liveHome={r.liveHome} liveAway={r.liveAway} liveNote={r.liveNote}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
