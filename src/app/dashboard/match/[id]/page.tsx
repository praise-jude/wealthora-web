import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { BetBuilder, type BuilderAnalysis, type BuilderMarket, type BuilderPreset } from "@/components/dashboard/BetBuilder";
import { LiveTracker } from "@/components/dashboard/LiveTracker";
import { formatOdds, isPlayerMarket, marketLabel, marketsIn, outcomesOf, parseMarket, pickLabel, playerName } from "@/lib/betting";
import { BUILDER_FAMILIES, builderPrice, fitGoals, jointChance } from "@/lib/builder";
import { clockNow } from "@/lib/virtual";
import { formatDateTime } from "@/lib/format";
import { get, listAll, Q } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { betBalance, fillFootballMarkets } from "@/server/betting";
import { addPlayerMarkets, eventModel, loadPlayerNames } from "@/server/playerstats";
import { betLimits, getSettings } from "@/server/settings";
import type { FixtureRow, SelectionRow } from "@/server/betting";
import { isLiveStatus, matchInfo } from "@/server/matchinfo";
import { playerSrc } from "@/lib/stream";
import { MatchChat } from "@/components/dashboard/MatchChat";
import { chatMessages } from "@/server/matchchat";
import { can } from "@/server/rbac";
import { site } from "@/lib/site";
import { sql } from "@/server/sql";
import { tableName } from "@/server/appwrite";

export const metadata: Metadata = { title: "Match" };
export const dynamic = "force-dynamic";

const icon: Record<string, string> = { Goal: "⚽", Card: "🟨", subst: "🔁", Var: "📺" };

export default async function MatchPage({ params }: PageProps<"/dashboard/match/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const f = /^[a-zA-Z0-9]{1,40}$/.test(id) ? await get<FixtureRow & { ext_id?: string | null }>("fixtures", id) : null;
  if (!f) notFound();
  // An older football match gets its full set of markets the first time it is opened (once; new matches already have them).
  if (f.sport === "Football" && f.status === "open" && new Date(f.starts_at).getTime() > clockNow() + 10 * 60_000) {
    await fillFootballMarkets(clockNow(), id).catch(() => 0);
    // Goalscorer, booking and card markets (big-five leagues, within 48 hours of kick-off): after the page is sent, as they may
    // need a call to the stats source; they show on the next refresh (the housekeeping run adds them anyway).
    const now = clockNow();
    after(() => addPlayerMarkets(now, id).catch(() => 0));
  }
  const [sels, info] = await Promise.all([listAll<SelectionRow>("selections", [Q.equal("fixture_id", id)]), matchInfo(f).catch(() => null)]);
  const prices = Object.fromEntries(sels.map((s) => [`${s.market}:${s.outcome}`, s]));
  const playerNames: Record<string, string> = await loadPlayerNames(sels.filter((s) => isPlayerMarket(s.market)).map((s) => s.outcome)).catch(() => ({}));
  /** A market's outcomes: fixed ones, or for goalscorer / booking markets the players priced on this match, favourite first. */
  const outs = (m: string) =>
    isPlayerMarket(m)
      ? sels.filter((s) => s.market === m).sort((a, b) => a.odds - b.odds).map((s) => ({ key: s.outcome, label: playerName(s.outcome).split(" ").slice(-1)[0]! }))
      : outcomesOf(m, f.sport);
  const live = info ? isLiveStatus(info.status) : false;
  // Bet Builder: football, real money on, before kick-off, with the match result priced.
  const cfg = await getSettings();
  const preMatch = f.status === "open" && new Date(f.starts_at).getTime() > clockNow();
  const builderMarkets: BuilderMarket[] =
    f.sport === "Football" && cfg.realBetting && preMatch && prices["1x2:home"]
      ? marketsIn(Object.keys(prices))
          .filter((m) => BUILDER_FAMILIES.includes(parseMarket(m)?.family ?? ""))
          .map((m) => ({
            market: m,
            label: marketLabel(m, f.sport),
            outcomes: outs(m)
              .filter((o) => prices[`${m}:${o.key}`]?.status === "open")
              .map((o) => ({ id: prices[`${m}:${o.key}`]!.$id, label: o.label, pick: pickLabel(m, o.key, f.home, f.away, f.sport), odds: prices[`${m}:${o.key}`]!.odds })),
          }))
          .filter((m) => m.outcomes.length > 0)
      : [];
  const balance = builderMarkets.length ? await betBalance(user.id, "real") : 0;
  // Bet Builder analysis: the score model fitted to this match's prices (expected goals, likely scores, key chances), and
  // popular builds priced the same way as any Bet Builder.
  const open: Record<string, number> = Object.fromEntries(sels.filter((s) => s.status === "open" && s.odds > 100).map((s) => [`${s.market}:${s.outcome}`, s.odds]));
  let builderAnalysis: BuilderAnalysis | null = null;
  let presets: BuilderPreset[] = [];
  if (builderMarkets.length >= 2 && open["1x2:home"] && open["1x2:draw"] && open["1x2:away"]) {
    const g = fitGoals({ home: open["1x2:home"]!, draw: open["1x2:draw"]!, away: open["1x2:away"]! }, open["ou25:over"] && open["ou25:under"] ? { over: open["ou25:over"]!, under: open["ou25:under"]! } : null);
    const ev = sels.some((s) => s.market === "gs") ? await eventModel(id) : null;
    const ch = (market: string, outcome: string) => jointChance([{ market, outcome }], g, ev);
    const scores: { score: string; p: number }[] = [];
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) scores.push({ score: `${i}–${j}`, p: ch("cs", `${i}-${j}`) });
    builderAnalysis = {
      xg: [+g.lh.toFixed(2), +g.la.toFixed(2)],
      scores: scores.sort((a, b) => b.p - a.p).slice(0, 5),
      scorers: ev
        ? Object.entries(ev.gs)
            .map(([pid, x]) => ({ name: playerNames[pid] ?? "Player", side: x.side, p: 1 - Math.exp(-(x.side === "h" ? g.lh : g.la) * x.q) }))
            .sort((a, b) => b.p - a.p)
            .slice(0, 4)
        : [],
      chances: [
        { label: `${f.home} win`, p: ch("1x2", "home") }, { label: "Draw", p: ch("1x2", "draw") }, { label: `${f.away} win`, p: ch("1x2", "away") },
        { label: "Over 1.5 goals", p: ch("ou15", "over") }, { label: "Over 2.5 goals", p: ch("ou25", "over") }, { label: "Over 3.5 goals", p: ch("ou35", "over") },
        { label: "Both teams score", p: ch("btts", "yes") }, { label: `${f.home} to score`, p: ch("hts", "yes") }, { label: `${f.away} to score`, p: ch("ats", "yes") },
      ],
    };
    const PRESETS: [string, string[]][] = [
      [`${f.home} win & over 1.5 goals`, ["1x2:home", "ou15:over"]], [`${f.away} win & over 1.5 goals`, ["1x2:away", "ou15:over"]],
      ["Both teams score & over 2.5", ["btts:yes", "ou25:over"]], [`${f.home} win & both teams score`, ["1x2:home", "btts:yes"]],
      [`${f.home} win to nil`, ["1x2:home", "ats:no"]], [`${f.away} win to nil`, ["1x2:away", "hts:no"]],
      [`${f.home} or draw & under 3.5`, ["dc:1x", "ou35:under"]], ["Tight game: no BTTS & under 2.5", ["btts:no", "ou25:under"]],
      ["Goals: over 2.5, odd total & BTTS", ["ou25:over", "oe:odd", "btts:yes"]],
    ];
    presets = PRESETS.flatMap(([label, keys]) => {
      if (!keys.every((k) => prices[k]?.status === "open")) return [];
      const q = builderPrice(open, keys.map((k) => ({ market: k.split(":")[0]!, outcome: k.split(":")[1]!, odds: open[k]! })));
      return "odds" in q ? [{ label, ids: keys.map((k) => prices[k]!.$id), odds: q.odds, chance: q.chance }] : [];
    });
    // Each side's likeliest scorer with his side winning (priced with the player model).
    if (ev) {
      for (const side of ["h", "a"] as const) {
        const top = Object.entries(ev.gs).filter(([, x]) => x.side === side).sort((a, b) => b[1].q - a[1].q)[0];
        const win = side === "h" ? "1x2:home" : "1x2:away";
        if (!top || prices[`gs:${top[0]}`]?.status !== "open" || !open[win]) continue;
        const q = builderPrice(open, [{ market: "1x2", outcome: side === "h" ? "home" : "away", odds: open[win]! }, { market: "gs", outcome: top[0], odds: open[`gs:${top[0]}`]! }], ev);
        if ("odds" in q) presets.unshift({ label: `${side === "h" ? f.home : f.away} win & ${playerNames[top[0]] ?? "their top scorer"} to score`, ids: [prices[win]!.$id, prices[`gs:${top[0]}`]!.$id], odds: q.odds, chance: q.chance });
      }
    }
    presets = presets.slice(0, 8);
  }
  const limits = betLimits(cfg);
  // Live video: members who have made a deposit can watch (like the big bookmakers, to keep the stream for real customers).
  const canWatch = f.stream_url
    ? !cfg.liveVideoMembersOnly || Number((await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind IN ('deposit', 'crypto_deposit', 'agent_deposit') AND status = 'completed'`, [user.id])).rows[0]?.n ?? 0) > 0
    : false;
  const chat = await chatMessages(f.$id, user.id).catch(() => []);
  const possession = info?.stats.find((x) => x.label === "Ball Possession");
  const homePossession = possession ? Number.parseInt(possession.home, 10) : NaN;
  const score = info?.score.home != null ? `${info.score.home} – ${info.score.away}` : f.status === "settled" ? `${f.home_score} – ${f.away_score}` : f.live_home != null ? `${f.live_home} – ${f.live_away}` : null;

  return (
    <>
      {live && <AutoRefresh every={30_000} />}
      <Card className="flex flex-col items-center gap-2 bg-black p-6 text-center text-white">
        <span className="text-xs uppercase tracking-wide text-gray-400">
          {f.sport} · {f.league}
        </span>
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
          <span className="text-right text-lg font-extrabold">{f.home}</span>
          <span className="rounded-lg bg-white/10 px-4 py-2 text-2xl font-extrabold tabular-nums">{score ?? "v"}</span>
          <span className="text-left text-lg font-extrabold">{f.away}</span>
        </div>
        {live ? (
          <StatusBadge tone="danger">LIVE {info?.status === "HT" ? "Half time" : `${info?.elapsed ?? ""}'`}</StatusBadge>
        ) : (
          <span className="text-xs text-gray-400">{f.status === "settled" ? "Full time" : formatDateTime(f.starts_at)}</span>
        )}
        {(f.status === "open" || f.status === "closed") && (
          <Link href={`/dashboard/sports?q=${encodeURIComponent(f.home)}`} prefetch={false} className="mt-2 inline-flex h-10 items-center rounded-full bg-orange px-6 text-sm font-bold text-white no-underline hover:bg-blue">
            Bet on this match
          </Link>
        )}
      </Card>

      {f.stream_url && f.status !== "settled" && f.status !== "void" && (
        <Card id="watch" className="flex flex-col gap-2 overflow-hidden p-0">
          {canWatch ? (
            <div className="relative aspect-video w-full bg-black">
              <iframe
                src={playerSrc(f.stream_url, site.url)}
                title={`${f.home} v ${f.away} live`}
                className="absolute inset-0 size-full"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 bg-black px-6 py-10 text-center text-white">
              <span className="text-lg font-extrabold">▶ This match is streamed live</span>
              <span className="text-sm text-gray-300">Make a deposit to watch live video of matches on Wealthora Bet.</span>
              <Link href="/dashboard/wallet#deposit" prefetch={false} className="mt-1 inline-flex h-10 items-center rounded-full bg-orange px-6 text-sm font-bold text-white no-underline hover:bg-blue">
                Add funds
              </Link>
            </div>
          )}
        </Card>
      )}

      {f.status !== "void" && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>💬 Watch party</CardTitle>
          <MatchChat fixtureId={f.$id} initial={chat} isAdmin={can(user.role, "support.manage")} live={live || Boolean(f.stream_url)} />
        </Card>
      )}

      {live && info && f.sport === "Football" && (
        <Card className="flex flex-col gap-2 p-4">
          <CardTitle>Live tracker</CardTitle>
          <LiveTracker home={f.home} away={f.away} score={score} elapsed={info.elapsed} status={info.status} events={info.events} possession={Number.isFinite(homePossession) ? homePossession : null} />
        </Card>
      )}

      {builderMarkets.length >= 2 && (
        <Card id="builder" className="flex scroll-mt-4 flex-col gap-3 p-5">
          <CardTitle>Bet Builder</CardTitle>
          <p className="m-0 text-sm text-body">Combine picks from this match, like a win and over 2.5 goals, into one bet with one price.</p>
          <BetBuilder markets={builderMarkets} balance={balance} minStake={limits.minStake} maxStake={limits.maxStake} analysis={builderAnalysis} presets={presets} home={f.home} away={f.away} />
        </Card>
      )}

      {info && info.events.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Match events</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {[...info.events].reverse().map((e, i) => (
              <li key={i} className={`flex items-center gap-3 ${e.side === "away" ? "flex-row-reverse text-right" : ""}`}>
                <span className="w-10 text-xs font-bold tabular-nums text-muted">{e.minute}&apos;</span>
                <span aria-hidden>{icon[e.type] ?? "•"}</span>
                <span>
                  {e.player} <span className="text-xs text-muted">{e.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {info && info.stats.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Statistics</CardTitle>
          <dl className="m-0 flex flex-col gap-2 text-sm">
            {info.stats.map((s) => (
              <div key={s.label} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <dd className="m-0 text-right font-bold tabular-nums">{s.home}</dd>
                <dt className="text-xs text-muted">{s.label}</dt>
                <dd className="m-0 font-bold tabular-nums">{s.away}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      {marketsIn(Object.keys(prices)).length > 0 && (f.status === "open" || f.status === "closed") && (
        <Card className="flex flex-col gap-3 p-5">
          <CardTitle>Odds</CardTitle>
          <div className="flex flex-wrap gap-x-6 gap-y-3">
            {marketsIn(Object.keys(prices)).map((m) => (
              <div key={m} className="flex flex-col gap-1">
                <span className="text-[11px] font-semibold text-muted">{marketLabel(m, f.sport)}</span>
                <div className="flex flex-wrap gap-1.5">
                  {outs(m)
                    .filter((o) => prices[`${m}:${o.key}`])
                    .map((o) => (
                      <span key={o.key} className="flex min-w-14 flex-col items-center rounded-md border border-line bg-field px-2 py-1 text-xs">
                        <span className="text-muted">{o.label}</span>
                        <span className="font-bold tabular-nums">{formatOdds(prices[`${m}:${o.key}`]!.odds)}</span>
                      </span>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {info && info.h2h.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>Last meetings</CardTitle>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {info.h2h.map((m, i) => (
              <li key={i} className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-3">
                <span className="text-xs text-muted">{m.date}</span>
                <span className="text-right">{m.home}</span>
                <span className="rounded bg-field px-2 font-bold tabular-nums">{m.score}</span>
                <span>{m.away}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {info && info.table.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>League table</CardTitle>
          <table className="w-full border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="px-2 py-1.5">#</th>
                <th className="px-2 py-1.5">Team</th>
                <th className="px-2 py-1.5">P</th>
                <th className="px-2 py-1.5">Pts</th>
                <th className="px-2 py-1.5">Form</th>
              </tr>
            </thead>
            <tbody>
              {info.table.map((r) => (
                <tr key={r.team} className={r.mine ? "bg-orange-tint font-bold" : ""}>
                  <td className="px-2 py-1.5">{r.rank}</td>
                  <td className="px-2 py-1.5">{r.team}</td>
                  <td className="px-2 py-1.5">{r.played}</td>
                  <td className="px-2 py-1.5">{r.points}</td>
                  <td className="px-2 py-1.5 font-mono text-xs">{r.form}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {!info && <p className="m-0 text-sm text-muted">Head-to-head, league tables and live statistics appear for matches that come in automatically from the sports data feed.</p>}
    </>
  );
}
