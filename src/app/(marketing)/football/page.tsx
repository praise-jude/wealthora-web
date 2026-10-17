import type { Metadata } from "next";
import Link from "next/link";
import { FaNewspaper } from "react-icons/fa6";
import { AutoRefresh } from "@/components/football/AutoRefresh";
import { Crest } from "@/components/football/Crest";
import { site } from "@/lib/site";
import { ttl } from "@/server/appwrite";
import { sameTeam } from "@/server/freefeed";
import { matchPath, publicMatches, type PublicMatch } from "@/server/matchpages";
import { COMPETITIONS, lagosDayFromToday, latestNews, scoresOn, type ScoreMatch } from "@/server/scores";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live football scores today: Premier League, Champions League, La Liga and more",
  description: "Live football scores, half-time and full-time results, fixtures, league tables and top scorers for the Premier League, Champions League, La Liga, Serie A, Bundesliga and more. Updated every minute.",
  alternates: { canonical: `${site.url}/football` },
};

const DAYS = { yesterday: -1, today: 0, tomorrow: 1 } as const;
type DayKey = keyof typeof DAYS;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });

/** Our own fixture for a scores-app match (same kick-off within 3 hours, both teams agree), for its odds and prediction. */
function ours(m: ScoreMatch, mine: PublicMatch[]): PublicMatch | undefined {
  const ko = Date.parse(m.kickoff);
  return mine.find((f) => Math.abs(Date.parse(f.startsAt) - ko) < 3 * 3_600_000 && sameTeam(f.home, m.home.name) >= 0.5 && sameTeam(f.away, m.away.name) >= 0.5);
}

function Status({ m }: { m: ScoreMatch }) {
  if (m.status === "live") return <span className="font-extrabold text-danger">{m.minute ?? "LIVE"}</span>;
  if (m.status === "ht") return <span className="font-extrabold text-danger">HT</span>;
  if (m.status === "ft") return <span className="font-semibold text-muted">FT</span>;
  if (m.status === "off") return <span className="text-xs font-semibold text-warning">Off</span>;
  return <span className="text-muted">{time(m.kickoff)}</span>;
}

function MatchRow({ m, mine }: { m: ScoreMatch; mine?: PublicMatch }) {
  const live = m.status === "live" || m.status === "ht";
  const body = (
    <>
      <span className="text-center text-[13px] tabular-nums">
        <Status m={m} />
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        {[m.home, m.away].map((t, i) => (
          <span key={i} className="flex min-w-0 items-center gap-2">
            <Crest src={t.crest} size={18} />
            <span className={`truncate ${m.status === "ft" && m.score && ((i === 0 && m.score.home > m.score.away) || (i === 1 && m.score.away > m.score.home)) ? "font-bold" : ""}`}>{t.name}</span>
          </span>
        ))}
      </span>
      <span className={`flex flex-col items-end gap-1 font-extrabold tabular-nums ${live ? "text-danger" : ""}`}>
        {m.score ? (
          <>
            <span>{m.score.home}</span>
            <span>{m.score.away}</span>
          </>
        ) : live ? (
          // Kicked off, score not in yet: a dash rather than a 0–0 we can't vouch for.
          <>
            <span>–</span>
            <span>–</span>
          </>
        ) : mine ? (
          <span className="text-xs font-semibold text-orange">Odds →</span>
        ) : null}
      </span>
    </>
  );
  const cls = "grid grid-cols-[48px_1fr_auto] items-center gap-3 px-4 py-2.5 text-sm text-ink no-underline";
  return (
    <li>
      {mine ? (
        <Link href={matchPath(mine)} prefetch={false} className={`${cls} hover:bg-field`}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {m.ht && (m.status === "ft" || m.status === "live") && <span className="block px-4 pb-2 pl-19 text-[11px] text-muted">Half-time {m.ht.home}–{m.ht.away}</span>}
    </li>
  );
}

export default async function FootballPage({ searchParams }: PageProps<"/football">) {
  const { day: raw } = await searchParams;
  const key: DayKey = raw === "yesterday" || raw === "tomorrow" ? raw : "today";
  const day = lagosDayFromToday(DAYS[key]);
  const [matches, mine, news] = await Promise.all([
    scoresOn(day).catch(() => null),
    ttl("publicMatches", 60_000, () => publicMatches()).catch(() => [] as PublicMatch[]),
    latestNews(4).catch(() => []),
  ]);
  const live = (matches ?? []).filter((m) => m.status === "live" || m.status === "ht");
  const groups = COMPETITIONS.map((c) => ({ c, list: (matches ?? []).filter((m) => m.code === c.code) })).filter((g) => g.list.length);
  const label = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(24px,5vw,56px)]">
      {key === "today" && <AutoRefresh seconds={60} />}
      <div className="mx-auto grid max-w-275 gap-6 lg:grid-cols-[1fr_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-[clamp(24px,4vw,36px)] font-extrabold">Live football scores</h1>
            <p className="m-0 text-sm text-body">{label}{key === "today" ? " · updates every minute" : ""}{live.length ? ` · ${live.length} live now` : ""}</p>
          </div>
          <nav aria-label="Day" className="flex gap-2">
            {(Object.keys(DAYS) as DayKey[]).map((k) => (
              <Link
                key={k}
                href={k === "today" ? "/football" : `/football?day=${k}`}
                aria-current={k === key ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold capitalize no-underline ${k === key ? "border-orange bg-orange-tint text-ink" : "border-line bg-card text-muted hover:text-ink"}`}
              >
                {k}
              </Link>
            ))}
          </nav>
          {matches === null && <p className="m-0 rounded-xl border border-line bg-card p-5 text-sm text-body">Scores can&apos;t be loaded right now. Try again in a minute.</p>}
          {matches !== null && groups.length === 0 && <p className="m-0 rounded-xl border border-line bg-card p-5 text-sm text-body">No matches in our competitions on this day.</p>}
          {groups.map(({ c, list }) => (
            <div key={c.code} className="overflow-hidden rounded-xl border border-line bg-card">
              <Link href={`/football/${c.code.toLowerCase()}`} className="flex items-center gap-2 border-b border-line bg-field px-4 py-2 no-underline hover:text-orange">
                <Crest src={list[0]!.emblem} size={18} />
                <span className="text-xs font-bold uppercase tracking-wide text-ink">{c.name}</span>
                <span className="text-xs text-muted">· {c.country}</span>
                <span className="ml-auto text-xs font-semibold text-orange">Table →</span>
              </Link>
              <ul className="m-0 list-none divide-y divide-line p-0">
                {list.map((m) => (
                  <MatchRow key={m.id} m={m} mine={ours(m, mine)} />
                ))}
              </ul>
            </div>
          ))}
          <p className="m-0 text-xs text-muted">Scores from football-data.org, about a minute behind TV. Goal times, cards and line-ups aren&apos;t included. 18+ for betting.</p>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Leagues</h2>
            <ul className="m-0 list-none p-0">
              {COMPETITIONS.slice(0, 10).map((c) => (
                <li key={c.code}>
                  <Link href={`/football/${c.code.toLowerCase()}`} className="flex items-center justify-between px-4 py-2 text-sm text-ink no-underline hover:bg-field">
                    {c.name} <span className="text-xs text-muted">{c.country}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <Link href="/football/news" className="flex items-center gap-2 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted no-underline hover:text-orange">
              <FaNewspaper aria-hidden /> Football news
            </Link>
            {news.length === 0 ? (
              <p className="m-0 px-4 py-3 text-sm text-muted">Round-ups of every league&apos;s results appear here the morning after.</p>
            ) : (
              <ul className="m-0 list-none divide-y divide-line p-0">
                {news.map((n) => (
                  <li key={n.id}>
                    <Link href={`/football/news/${n.id}`} className="block px-4 py-2.5 text-sm font-semibold text-ink no-underline hover:bg-field">
                      {n.title}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Link href="/tips" className="rounded-xl bg-orange px-4 py-3 text-center text-sm font-bold text-white no-underline hover:bg-blue">
            Today&apos;s free AI tips →
          </Link>
        </aside>
      </div>
    </section>
  );
}
