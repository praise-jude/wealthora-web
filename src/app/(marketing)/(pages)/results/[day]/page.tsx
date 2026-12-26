import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { site } from "@/lib/site";
import { clockNow } from "@/lib/virtual";
import { lagosDay, matchesOnDay, matchPath, type PublicMatch } from "@/server/matchpages";

export const dynamic = "force-dynamic";

const dayName = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });
const valid = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(`${day}T12:00:00+01:00`));

export async function generateMetadata({ params }: { params: Promise<{ day: string }> }): Promise<Metadata> {
  const { day } = await params;
  if (!valid(day)) return { title: "Results", robots: { index: false } };
  const matches = await matchesOnDay(day);
  const finished = matches.filter((m) => m.score).length;
  return {
    title: `Football results ${dayName(day)}`,
    description: `${finished ? `${finished} football results` : "Football fixtures and results"} from ${dayName(day)}: final scores and the prediction our AI made before each match.`,
    alternates: { canonical: `${site.url}/results/${day}` },
    // A day with no matches has nothing for Google.
    ...(matches.length ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function ResultsDay({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!valid(day)) notFound();
  const matches = await matchesOnDay(day);
  const leagues = new Map<string, PublicMatch[]>();
  for (const m of matches) leagues.set(m.league, [...(leagues.get(m.league) ?? []), m]);
  const t = Date.parse(`${day}T12:00:00+01:00`);
  const prev = lagosDay(t - 86_400_000), next = lagosDay(t + 86_400_000);
  const today = lagosDay(clockNow());
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-190 flex-col gap-5">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-x-2 text-sm">
          <Link href="/matches" prefetch={false}>Matches</Link>
          <span aria-hidden>›</span>
          <Link href="/results" prefetch={false}>Results</Link>
        </nav>
        <h1 className="m-0 text-[clamp(26px,4vw,36px)] font-extrabold">Football results: {dayName(day)}</h1>
        {matches.length === 0 ? (
          <p className="m-0 rounded-2xl border border-line bg-card p-6 text-body">We have no matches on this day.</p>
        ) : (
          [...leagues].map(([league, list]) => (
            <div key={league} className="overflow-hidden rounded-2xl border border-line bg-card">
              <h2 className="m-0 border-b border-line px-4 py-2.5 text-sm font-extrabold">{league}</h2>
              <ul className="m-0 list-none p-0">
                {list.map((m) => (
                  <li key={m.id}>
                    <Link href={matchPath(m)} prefetch={false} className="grid grid-cols-[52px_1fr_auto] items-center gap-3 px-4 py-2.5 text-sm text-ink no-underline hover:bg-field">
                      <span className="text-muted">{m.score ? "FT" : m.live ? (m.live.note ?? "LIVE") : time(m.startsAt)}</span>
                      <span className="truncate">
                        {m.home} vs {m.away}
                      </span>
                      <strong className="tabular-nums">{m.score ?? (m.live ? `${m.live.home}–${m.live.away}` : "Preview →")}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
        <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold">
          <Link href={`/results/${prev}`} prefetch={false}>← {dayName(prev)}</Link>
          {next <= today && <Link href={`/results/${next}`} prefetch={false}>{dayName(next)} →</Link>}
        </div>
      </div>
    </section>
  );
}
