import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FaArrowRightArrowLeft, FaFutbol } from "react-icons/fa6";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Crest } from "@/components/football/Crest";
import { ProLock } from "@/components/football/ProLock";
import { requireUser } from "@/server/auth";
import { ttl } from "@/server/appwrite";
import { sameTeam } from "@/server/freefeed";
import { publicMatches, type PublicMatch } from "@/server/matchpages";
import { matchDetail, scoresPro, type Lineup, type TimelineEvent } from "@/server/scores";

export const metadata: Metadata = { title: "Match centre" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function Icon({ e }: { e: TimelineEvent }) {
  if (e.kind === "yellow") return <span aria-label="Yellow card" className="inline-block h-4 w-3 rounded-sm bg-yellow-400" />;
  if (e.kind === "red") return <span aria-label="Red card" className="inline-block h-4 w-3 rounded-sm bg-danger" />;
  if (e.kind === "sub") return <FaArrowRightArrowLeft aria-label="Substitution" className="text-success" />;
  return <FaFutbol aria-label={e.kind === "own" ? "Own goal" : "Goal"} className={e.kind === "own" ? "text-danger" : "text-ink"} />;
}

function Event({ e }: { e: TimelineEvent }) {
  const home = e.side === "home";
  const body = (
    <span className={`flex min-w-0 flex-col ${home ? "items-end text-right" : "items-start text-left"}`}>
      <span className={`truncate ${e.kind === "goal" || e.kind === "pen" || e.kind === "own" ? "font-extrabold" : "font-semibold"}`}>
        {e.text}
        {e.score && <span className="ml-1.5 text-orange">{e.score}</span>}
      </span>
      {e.detail && <span className="truncate text-xs text-muted">{e.detail}</span>}
    </span>
  );
  return (
    <li className="grid grid-cols-[1fr_56px_1fr] items-center gap-2 px-3 py-2 text-sm">
      <span className="flex min-w-0 items-center justify-end gap-2">{home && <>{body}<Icon e={e} /></>}</span>
      <span className="text-center text-xs font-bold tabular-nums text-muted">{e.minute}{e.extra ? `+${e.extra}` : ""}&apos;</span>
      <span className="flex min-w-0 items-center gap-2">{!home && <><Icon e={e} />{body}</>}</span>
    </li>
  );
}

function Team({ name, crest, l }: { name: string; crest: string | null; l: Lineup }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <span className="flex items-center gap-2 font-extrabold">
        <Crest src={crest} size={20} /> <span className="truncate">{name}</span>
        {l.formation && <span className="ml-auto text-xs font-semibold text-muted">{l.formation}</span>}
      </span>
      <ol className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
        {l.starters.map((p) => (
          <li key={`${p.number}${p.name}`} className="flex gap-2">
            <span className="w-6 text-right tabular-nums text-muted">{p.number ?? ""}</span>
            <span className="truncate">{p.name}</span>
          </li>
        ))}
      </ol>
      {l.bench.length > 0 && (
        <>
          <span className="mt-1 text-xs font-bold uppercase tracking-wide text-muted">Bench</span>
          <ol className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-body">
            {l.bench.map((p) => (
              <li key={`${p.number}${p.name}`} className="flex gap-2">
                <span className="w-6 text-right tabular-nums text-muted">{p.number ?? ""}</span>
                <span className="truncate">{p.name}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

export default async function MatchCentre({ params }: PageProps<"/dashboard/football/match/[id]">) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [m, pro, mine] = await Promise.all([
    matchDetail(id).catch(() => null),
    scoresPro(user),
    ttl("publicMatches", 60_000, () => publicMatches()).catch(() => [] as PublicMatch[]),
  ]);
  if (!m) notFound();
  const live = m.status === "live" || m.status === "ht";
  // Our own fixture for this match (same kick-off within 3 hours, both teams agree): its odds are one tap away.
  const ours = mine.find((f) => Math.abs(Date.parse(f.startsAt) - Date.parse(m.kickoff)) < 3 * 3_600_000 && sameTeam(f.home, m.home.name) >= 0.5 && sameTeam(f.away, m.away.name) >= 0.5);
  const status = m.status === "ft" ? "Full time" : m.status === "ht" ? "Half-time" : live ? (m.minute ?? "Live") : m.status === "off" ? "Postponed" : when(m.kickoff);

  return (
    <>
      {live && <AutoRefresh every={30_000} />}
      <Link href="/dashboard/football" className="w-fit text-sm font-semibold text-orange no-underline">← Live scores</Link>

      <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-card p-5">
        <span className="text-xs font-bold uppercase tracking-wide text-muted">{m.league}{m.matchday ? ` · round ${m.matchday}` : ""}</span>
        <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3">
          <span className="flex min-w-0 flex-col items-center gap-2 text-center">
            <Crest src={m.home.crest} size={56} />
            <span className="text-sm font-extrabold sm:text-base">{m.home.name}</span>
          </span>
          <span className="flex flex-col items-center gap-1">
            <span className={`text-4xl font-extrabold tabular-nums ${live ? "text-danger" : ""}`}>{m.score ? `${m.score.home} – ${m.score.away}` : "vs"}</span>
            <span className={`text-sm font-bold ${live ? "text-danger" : "text-muted"}`}>{status}</span>
            {m.ht && m.status !== "upcoming" && <span className="text-xs text-muted">HT {m.ht.home}–{m.ht.away}</span>}
          </span>
          <span className="flex min-w-0 flex-col items-center gap-2 text-center">
            <Crest src={m.away.crest} size={56} />
            <span className="text-sm font-extrabold sm:text-base">{m.away.name}</span>
          </span>
        </div>
        <span className="text-center text-xs text-muted">
          {[m.venue, m.referee && `Referee: ${m.referee}`, m.attendance && `Attendance: ${m.attendance.toLocaleString("en-US")}`].filter(Boolean).join(" · ")}
        </span>
        {ours && m.status !== "ft" && (
          <Link href={`/dashboard/match/${ours.id}`} className="inline-flex h-10 items-center rounded-lg bg-orange px-5 text-sm font-bold text-white no-underline hover:bg-blue">
            Bet on this match →
          </Link>
        )}
      </div>

      {!pro ? (
        <ProLock what="Goal scorers, cards, substitutions and line-ups" />
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Timeline</h2>
            {m.events.length === 0 ? (
              <p className="m-0 p-4 text-sm text-muted">{m.status === "upcoming" ? "Goals, cards and substitutions appear here once the match starts." : m.deep ? "Nothing yet." : "Match events aren't available for this match."}</p>
            ) : (
              <ul className="m-0 list-none divide-y divide-line p-0">
                {m.events.map((e, i) => (
                  <Event key={i} e={e} />
                ))}
              </ul>
            )}
          </div>
          <div className="overflow-hidden rounded-xl border border-line bg-card">
            <h2 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">Line-ups</h2>
            {!m.lineups ? (
              <p className="m-0 p-4 text-sm text-muted">Line-ups usually appear about an hour before kick-off.</p>
            ) : (
              <div className="grid grid-cols-2 gap-4 p-4">
                <Team name={m.home.name} crest={m.home.crest} l={m.lineups.home} />
                <Team name={m.away.name} crest={m.away.crest} l={m.lineups.away} />
              </div>
            )}
          </div>
        </div>
      )}
      <p className="m-0 text-xs text-muted">Live data from football-data.org.{live ? " Refreshes every 30 seconds." : ""}</p>
    </>
  );
}
