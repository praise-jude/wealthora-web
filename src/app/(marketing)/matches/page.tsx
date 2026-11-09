import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/Button";
import { TelegramJoin } from "@/components/TelegramJoin";
import { AdSlot } from "@/components/AdSlot";
import { site } from "@/lib/site";
import { ttl } from "@/server/appwrite";
import { matchPath, publicMatches, type PublicMatch } from "@/server/matchpages";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Football live scores, fixtures and results today",
  description: "Live football scores, today's fixtures and latest results from the Premier League, NPFL, La Liga, Champions League and more, with free AI predictions for every match.",
  alternates: { canonical: `${site.url}/matches` },
};

const lagosDay = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 10);
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
const dayName = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });

function Row({ m }: { m: PublicMatch }) {
  const waiting = m.played && !m.live && !m.score;
  return (
    <li>
      <Link href={matchPath(m)} prefetch={false} className="grid grid-cols-[52px_1fr_auto] items-center gap-3 px-4 py-2.5 text-sm text-ink no-underline hover:bg-field">
        <span className={m.live ? "font-bold text-danger" : "text-muted"}>{m.live ? (m.live.note ?? "LIVE") : m.score ? "FT" : waiting ? "Played" : time(m.startsAt)}</span>
        <span className="flex min-w-0 flex-col">
          {m.hasVideo && <span className="w-fit rounded bg-danger px-1.5 text-[10px] font-extrabold text-white">{m.stream ? "📺 WATCH LIVE" : "📺 LIVE VIDEO"}</span>}
          <span className="truncate">{m.home}</span>
          <span className="truncate">{m.away}</span>
        </span>
        <span className="flex flex-col items-end font-bold tabular-nums">
          {m.live ? (
            <>
              <span className="text-danger">{m.live.home}</span>
              <span className="text-danger">{m.live.away}</span>
            </>
          ) : m.score ? (
            m.score.split("–").map((x, i) => <span key={i}>{x}</span>)
          ) : waiting ? (
            <span className="text-xs font-semibold text-muted">Result soon</span>
          ) : (
            <span className="text-xs font-semibold text-orange">Prediction →</span>
          )}
        </span>
      </Link>
    </li>
  );
}

export default async function MatchesPage() {
  const matches = await ttl("publicMatches", 60_000, () => publicMatches());
  const today = lagosDay(new Date().toISOString());
  const live = matches.filter((m) => m.live);
  const byDay = new Map<string, Map<string, PublicMatch[]>>();
  for (const m of matches) {
    if (m.live) continue;
    const d = lagosDay(m.startsAt);
    const leagues = byDay.get(d) ?? new Map<string, PublicMatch[]>();
    leagues.set(m.league, [...(leagues.get(m.league) ?? []), m]);
    byDay.set(d, leagues);
  }
  const days = [...byDay.keys()].sort((a, b) => (a === today ? -1 : b === today ? 1 : a < b ? (a < today ? 1 : -1) : a < today ? -1 : 1));

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[900px] flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Football: live scores, fixtures and results</h1>
          <p className="m-0 text-body">Tap any match for its free AI prediction: the chance of each result, expected goals and the most likely scores.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/tips" size="sm" shape="lg">
              Today&apos;s AI Tips
            </ButtonLink>
            <ButtonLink href="/sign-up" size="sm" shape="lg" variant="outline">
              Create free account
            </ButtonLink>
          </div>
        </div>
        <TelegramJoin compact />
        <AdSlot slot="matches" />
        {live.length > 0 && (
          <div className="overflow-hidden rounded-xl border border-danger bg-card">
            <h2 className="m-0 bg-danger-tint px-4 py-2 text-sm font-extrabold uppercase tracking-wide text-danger">Live now</h2>
            <ul className="m-0 list-none divide-y divide-line p-0">
              {live.map((m) => (
                <Row key={m.id} m={m} />
              ))}
            </ul>
          </div>
        )}
        {matches.length === 0 && <p className="m-0 rounded-xl border border-line bg-card p-6 text-body">No matches to show right now. Check back soon.</p>}
        {days.map((d) => (
          <div key={d} className="flex flex-col gap-3">
            <h2 className="m-0 text-lg font-extrabold">{d === today ? `Today · ${dayName(d)}` : dayName(d)}</h2>
            {[...byDay.get(d)!.entries()].map(([league, list]) => (
              <div key={league} className="overflow-hidden rounded-xl border border-line bg-card">
                <h3 className="m-0 border-b border-line bg-field px-4 py-2 text-xs font-bold uppercase tracking-wide text-muted">{league}</h3>
                <ul className="m-0 list-none divide-y divide-line p-0">
                  {list.map((m) => (
                    <Row key={m.id} m={m} />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
        <p className="m-0 text-xs text-muted">Scores update every minute. Predictions come from a statistical model of each match&apos;s prices and are not guarantees. 18+.</p>
      </div>
    </section>
  );
}
