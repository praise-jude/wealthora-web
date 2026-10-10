import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { formatOdds } from "@/lib/betting";
import { site } from "@/lib/site";
import { matchPath, publicMatch } from "@/server/matchpages";
import { MatchAsk } from "@/components/landing/MatchAsk";
import { AdSlot } from "@/components/AdSlot";
import { LivePlayer } from "@/components/landing/LivePlayer";
import { getSettings } from "@/server/settings";
import { clockNow } from "@/lib/virtual";
import { aiOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";

const idOf = (slug: string) => slug.split("-")[0] ?? "";
const pct = (p: number) => `${Math.round(p * 100)}%`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export async function generateMetadata({ params }: PageProps<"/matches/[slug]">): Promise<Metadata> {
  const r = await publicMatch(idOf((await params).slug));
  if (!r) return { title: "Match not found" };
  const { match: m } = r;
  return {
    title: `${m.home} vs ${m.away} prediction, odds and live score`,
    description: `${m.home} vs ${m.away} (${m.league}): free AI prediction with the chance of each result, expected goals, most likely scores and the live score.`,
    alternates: { canonical: `${site.url}${matchPath(m)}` },
  };
}

function Bar({ label, p }: { label: string; p: number }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="flex justify-between text-sm">
        <span>{label}</span>
        <strong className="tabular-nums">{pct(p)}</strong>
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-field">
        <span className="block h-full rounded-full bg-orange" style={{ width: pct(p) }} />
      </span>
    </div>
  );
}

export default async function MatchPage({ params }: PageProps<"/matches/[slug]">) {
  const { slug } = await params;
  const r = await publicMatch(idOf(slug));
  if (!r) notFound();
  const { match: m, chances: c, odds } = r;
  // One address per match: an old or mistyped name part redirects to the right one.
  if (`/matches/${slug}` !== matchPath(m)) permanentRedirect(matchPath(m));
  const pick = c ? (c.home >= c.away && c.home >= c.draw ? `${m.home} to win` : c.away >= c.draw ? `${m.away} to win` : "Draw") : null;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "SportsEvent", name: `${m.home} vs ${m.away}`, startDate: m.startsAt, sport: "Football",
    homeTeam: { "@type": "SportsTeam", name: m.home }, awayTeam: { "@type": "SportsTeam", name: m.away }, location: { "@type": "Place", name: m.league },
  };

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mx-auto flex max-w-[760px] flex-col gap-6">
        <Link href="/matches" prefetch={false} className="w-fit text-sm">
          ← All matches
        </Link>
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-6 text-center">
          <span className="text-xs font-bold uppercase tracking-wide text-muted">
            {m.league} · {when(m.startsAt)}
          </span>
          <h1 className="m-0 text-[clamp(24px,4vw,36px)] font-extrabold">
            {m.home} vs {m.away}
          </h1>
          {m.live ? (
            <span className="text-4xl font-extrabold tabular-nums text-danger">
              {m.live.home} – {m.live.away} <span className="text-base">{m.live.note ?? "LIVE"}</span>
            </span>
          ) : m.score ? (
            <span className="text-4xl font-extrabold tabular-nums">{m.score} <span className="text-base text-muted">Full time</span></span>
          ) : (
            <span className="text-sm text-muted">{Date.parse(m.startsAt) <= clockNow() ? "Playing now · the result comes in at full time" : "Not started yet"}</span>
          )}
        </div>

        {m.stream ? (
          <LivePlayer stream={m.stream} title={`${m.home} v ${m.away} live`} membersOnly={(await getSettings()).liveVideoMembersOnly} memberHref={`/dashboard/match/${m.id}`} />
        ) : m.hasVideo ? (
          <p className="m-0 rounded-2xl border border-orange bg-card p-4 text-center text-sm font-semibold">📺 Live video of this match starts here 30 minutes before kick-off.</p>
        ) : null}

        {c ? (
          <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6">
            <h2 className="m-0 text-xl font-extrabold">
              {m.home} vs {m.away} prediction
            </h2>
            {pick && (
              <p className="m-0 text-body">
                Our model makes <strong className="text-orange">{pick}</strong> the most likely result, and expects about{" "}
                <strong>
                  {c.xgHome.toFixed(1)}–{c.xgAway.toFixed(1)}
                </strong>{" "}
                goals.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Bar label={`${m.home} win`} p={c.home} />
              <Bar label="Draw" p={c.draw} />
              <Bar label={`${m.away} win`} p={c.away} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Bar label="Over 2.5 goals" p={c.over25} />
              <Bar label="Both teams to score" p={c.btts} />
            </div>
            <p className="m-0 text-sm text-body">
              Most likely scores: <strong>{c.likely.join(" · ")}</strong>
            </p>
            {r.engine?.value && (
              <p className="m-0 rounded-lg border border-orange bg-orange-tint px-3 py-2 text-sm text-body">
                <strong>Model pick:</strong>{" "}
                {{ home: m.home, draw: "Draw", away: m.away, over: "Over 2.5 goals", under: "Under 2.5 goals" }[r.engine.value.pick]} at {formatOdds(r.engine.value.odds)}. Our
                own team-strength model rates it about {Math.round(r.engine.value.edge * 100)}% above its price. An experimental pick from our model, not a sure bet: it
                loses often.
              </p>
            )}
            {odds["1x2:home"] && (
              <p className="m-0 text-xs text-muted">
                Odds: {m.home} {formatOdds(odds["1x2:home"]!)} · Draw {formatOdds(odds["1x2:draw"]!)} · {m.away} {formatOdds(odds["1x2:away"]!)}
              </p>
            )}
          </div>
        ) : (
          <p className="m-0 rounded-2xl border border-line bg-card p-6 text-body">The prediction for this match appears once its odds are available.</p>
        )}

        {c && !(await aiOff("assistant")) && <MatchAsk fixtureId={m.id} home={m.home} away={m.away} />}

        <AdSlot slot="matches" />

        <div className="flex flex-col items-start gap-3 rounded-2xl bg-[linear-gradient(135deg,#1e1b4b,#7c2d12)] p-6 text-white">
          <strong className="text-xl">Free AI tips every day</strong>
          <p className="m-0 text-sm text-white/85">See today&apos;s best predictions with their chances and our honest win record, or create a free account.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/tips" shape="lg">
              Today&apos;s AI Tips
            </ButtonLink>
            <ButtonLink href="/sign-up" shape="lg" variant="outline-dark">
              Create free account
            </ButtonLink>
          </div>
        </div>
        <p className="m-0 text-xs text-muted">Predictions come from a statistical model of the match prices, not inside information, and are never guaranteed. 18+ only.</p>
      </div>
    </section>
  );
}
