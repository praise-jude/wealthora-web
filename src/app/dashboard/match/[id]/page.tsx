import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatOdds, marketLabel, marketsIn, outcomesOf } from "@/lib/betting";
import { formatDateTime } from "@/lib/format";
import { get, listAll, Q } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import type { FixtureRow, SelectionRow } from "@/server/betting";
import { isLiveStatus, matchInfo } from "@/server/matchinfo";

export const metadata: Metadata = { title: "Match" };
export const dynamic = "force-dynamic";

const icon: Record<string, string> = { Goal: "⚽", Card: "🟨", subst: "🔁", Var: "📺" };

export default async function MatchPage({ params }: PageProps<"/dashboard/match/[id]">) {
  await requireUser();
  const { id } = await params;
  const f = /^[a-zA-Z0-9]{1,40}$/.test(id) ? await get<FixtureRow & { ext_id?: string | null }>("fixtures", id) : null;
  if (!f) notFound();
  const [sels, info] = await Promise.all([listAll<SelectionRow>("selections", [Q.equal("fixture_id", id)]), matchInfo(f).catch(() => null)]);
  const prices = Object.fromEntries(sels.map((s) => [`${s.market}:${s.outcome}`, s]));
  const live = info ? isLiveStatus(info.status) : false;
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
                  {outcomesOf(m, f.sport)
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
