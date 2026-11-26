import type { Metadata } from "next";
import { FeedControls } from "@/components/admin/FeedCard";
import { FreeFeedSync } from "@/components/admin/FreeFeedSync";
import { FREE_LEAGUES, freeFeedEnabled, freeFeedState } from "@/server/freefeed";
import { FixtureControls, NewFixtureForm } from "@/components/admin/SportsbookAdmin";
import { TipsAdmin } from "@/components/admin/TipsAdmin";
import { SportsbookSearch } from "@/components/admin/SportsbookSearch";
import { listTipsAdmin } from "@/server/tips";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { requireAdmin } from "@/server/auth";
import { formatOdds, K, mainMarket, marketsIn, outcomesOf } from "@/lib/betting";
import { formatDateTime, formatMoney } from "@/lib/format";
import { listFixturesAdmin, realExposure } from "@/server/betting";
import { dayOf } from "@/server/agents";
import { feedEnabled, feedQueueSize, getFeedConfig, getFeedState, KNOWN_LEAGUES } from "@/server/feed";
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
  const [rows, exposure, settings, feedCfg, feed, queued, tips] = await Promise.all([listFixturesAdmin(), realExposure(), getSettings(), getFeedConfig(), getFeedState(), feedQueueSize(), listTipsAdmin()]);
  const connected = feedEnabled();
  const freeOn = freeFeedEnabled();
  const free = freeOn ? await freeFeedState() : null;
  const today = dayOf();
  const waiting = rows.filter((r) => (r.status === "open" || r.status === "closed") && r.started && !r.liveOpen).length;
  const liveCount = rows.filter((r) => (r.status === "open" || r.status === "closed") && r.liveOpen).length;
  // For the search box: each fixture's filter states.
  const statesOf = (r: (typeof rows)[number]) => {
    const live = r.status === "open" || r.status === "closed";
    const st = [live && r.liveOpen ? "live" : live && r.started ? "waiting" : live ? "upcoming" : r.status];
    if (r.stream && live) st.push("video");
    return st;
  };
  const counts: Record<string, number> = {};
  for (const r of rows) for (const st of statesOf(r)) counts[st] = (counts[st] ?? 0) + 1;

  return (
    <>
      <Card className="flex flex-col gap-1 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-lg font-extrabold">
            {rows.length} fixture{rows.length === 1 ? "" : "s"}
          </h2>
          {rows.length > 0 && (
            <a href="#fixtures" className="inline-flex h-10 items-center rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
              🔍 Find a match
            </a>
          )}
        </div>
        <p className="m-0 text-sm text-muted">
          {waiting > 0 ? `${waiting} kicked off and waiting for a result.` : "No fixtures are waiting for a result."}{" "}
          {liveCount > 0 && `${liveCount} live right now: keep watching and enter every goal. `}
          {settings.realBetting ? "Members are betting with REAL money." : "Members are betting with demo money only (switch real money on in Settings)."}{" "}
          {exposure.bets > 0 && `Open real-money bets: ${exposure.bets}, staked ${formatMoney(exposure.staked / K)}, you owe up to ${formatMoney(exposure.potential / K)} if they all win.`}
        </p>
      </Card>

      {free && (
        <Card className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Free football feed</CardTitle>
            <StatusBadge tone={free.error ? "warning" : "success"}>{free.error ? "Running · last sync failed" : "Running"}</StatusBadge>
          </div>
          <p className="m-0 text-sm leading-relaxed text-body">
            Fixtures and odds (average of UK bookmakers) from The Odds API, results from football-data.org, for: {FREE_LEAGUES.map((l) => l.name).join(", ")}. Each league is
            fetched once a day when it plays; results come in after full time (no live scores). Good for AI Tips and match pages; use a paid feed for real-money betting.
          </p>
          <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted">Last sync</dt>
              <dd className="m-0 font-semibold">{free.lastRun ? formatDateTime(free.lastRun) : "Not yet"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Odds credits left this month</dt>
              <dd className="m-0 font-semibold">{free.credits ?? "–"} of 500</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Last result</dt>
              <dd className="m-0 font-semibold">{free.summary || "–"}</dd>
            </div>
          </dl>
          {free.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{free.error}</p>}
          <FreeFeedSync />
        </Card>
      )}

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Sports data feed</CardTitle>
          <StatusBadge tone={connected ? (feed.error ? "warning" : "success") : "neutral"}>{connected ? (feed.error ? "Connected · last sync failed" : "Connected") : freeOn ? "Not in use (free feed running)" : "Not connected"}</StatusBadge>
        </div>
        {connected ? (
          <>
            <p className="m-0 text-sm leading-relaxed text-body">
              Football fixtures, odds and results come in automatically from API-Football. Imported matches settle themselves after full time
              {feedCfg.autoSettle ? "" : " (switched off: enter results yourself)"}. You can still change odds, stop betting or cancel any of them below.
            </p>
            <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted">Last sync</dt>
                <dd className="m-0 font-semibold">{feed.lastRun ? formatDateTime(feed.lastRun) : "Not yet"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">API calls today</dt>
                <dd className="m-0 font-semibold">
                  {feed.day === today ? feed.requests : 0} of {feedCfg.dailyRequests}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Waiting for odds</dt>
                <dd className="m-0 font-semibold">{queued} fixture{queued === 1 ? "" : "s"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Leagues</dt>
                <dd className="m-0 font-semibold">{feedCfg.leagues.length}</dd>
              </div>
            </dl>
            {feed.summary && <p className="m-0 text-xs text-muted">Last sync: {feed.summary}</p>}
            {feed.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{feed.error}</p>}
            <FeedControls cfg={feedCfg} known={KNOWN_LEAGUES} canSync />
          </>
        ) : freeOn ? (
          <>
            <p className="m-0 text-sm leading-relaxed text-body">The free football feed (card above) brings in fixtures, odds and results. Press Sync now to run it straight away.</p>
            <FreeFeedSync />
          </>
        ) : (
          <>
            <p className="m-0 text-sm leading-relaxed text-body">
              No football feed is connected on this deployment, so fixtures must be added by hand below. For the free feed, put <code className="mx-1 rounded bg-field px-1.5 py-0.5 text-xs">ODDS_API_KEY</code>
              and <code className="mx-1 rounded bg-field px-1.5 py-0.5 text-xs">FOOTBALL_DATA_KEY</code> in the server settings → Settings → Environment Variables (tick Production) and redeploy. For the
              paid feed, put your API-Football key in <code className="mx-1 rounded bg-field px-1.5 py-0.5 text-xs">SPORTS_FEED_KEY</code>.
            </p>
            <p className="m-0 rounded-md bg-field px-3 py-2 text-xs text-muted">
              Keys seen by the site: ODDS_API_KEY {process.env.ODDS_API_KEY ? "set" : "missing"} · FOOTBALL_DATA_KEY {process.env.FOOTBALL_DATA_KEY ? "set" : "missing"} · SPORTS_FEED_KEY{" "}
              {process.env.SPORTS_FEED_KEY ? "set" : "missing"}
            </p>
            <FreeFeedSync />
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Featured picks and boosted combos</CardTitle>
        <TipsAdmin tips={tips.map((t) => ({ id: t.id, title: t.title, code: t.code, odds: t.odds, boostOdds: t.boostOdds, maxStake: t.maxStake, showing: t.showing, legs: t.legs.map((l) => ({ pick: l.pick, match: l.match })) }))} />
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <CardTitle>Add a fixture</CardTitle>
        <NewFixtureForm />
      </Card>

      <Card id="fixtures" className="flex scroll-mt-4 flex-col p-5">
        {rows.length > 0 && <SportsbookSearch counts={counts} total={rows.length} />}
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
                <li
                  key={r.id}
                  data-fx={`${r.home} ${r.away} ${r.home} v ${r.away} ${r.league} ${r.sport} ${formatDateTime(r.startsAt)} ${new Date(r.startsAt).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "short" })}`.toLowerCase()}
                  data-state={statesOf(r).join(" ")}
                  className="flex flex-col gap-3 border-t border-line-soft py-4 first:border-t-0"
                >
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
                    inPlay={r.inPlay} liveOpen={r.liveOpen} liveHome={r.liveHome} liveAway={r.liveAway} liveNote={r.liveNote} stream={r.stream}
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
