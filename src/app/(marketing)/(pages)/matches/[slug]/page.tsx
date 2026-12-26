import type { Metadata } from "next";
import { CornersCard } from "@/components/football/CornersCard";
import { statsForFixture } from "@/server/corners";
import { MatchHeader } from "@/components/football/MatchHeader";
import { headerForFixture } from "@/server/scores";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ButtonLink } from "@/components/ui/Button";
import { formatOdds } from "@/lib/betting";
import { site } from "@/lib/site";
import { lagosDay, matchPath, matchPreview, publicMatch, relatedMatches, worthIndexing } from "@/server/matchpages";
import { confidenceNote, pickOptions } from "@/server/preview";
import { SavePicks } from "@/components/landing/SavePicks";
import { pickFor } from "@/server/picks";
import { MatchAsk } from "@/components/landing/MatchAsk";
import { RemindButton } from "@/components/RemindButton";
import { isFollowing } from "@/server/reminders";
import { AdSlot } from "@/components/AdSlot";
import { LivePlayer } from "@/components/landing/LivePlayer";
import { getSettings } from "@/server/settings";
import { clockNow } from "@/lib/virtual";
import { getCurrentUser } from "@/server/auth";
import { aiOff } from "@/server/gamecontrols";

export const dynamic = "force-dynamic";

const idOf = (slug: string) => slug.split("-")[0] ?? "";
const pct = (p: number) => `${Math.round(p * 100)}%`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export async function generateMetadata({ params }: PageProps<"/matches/[slug]">): Promise<Metadata> {
  const id = idOf((await params).slug);
  const [r, preview] = await Promise.all([publicMatch(id), matchPreview(id).catch(() => null)]);
  if (!r) return { title: "Match not found", robots: { index: false } };
  const { match: m, chances: c } = r;
  const day = new Date(m.startsAt).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "long", year: "numeric" });
  const fav = c ? favourite(c, m.home, m.away) : null;
  const title = m.score
    ? `${m.home} ${m.score} ${m.away}: result, stats and our prediction`
    : m.live
      ? `${m.home} vs ${m.away} live score, odds and prediction`
      : `${m.home} vs ${m.away} prediction, odds and preview (${day})`;
  const description = m.score
    ? `${m.home} ${m.score} ${m.away} (${m.league}, ${day}): full-time result${fav ? `. Before kick-off our model made ${fav.name} ${fav.pct}` : ""}, with the expected goals and most likely scores we gave.`
    : `${m.home} vs ${m.away}, ${m.league}, ${day}: free AI prediction${fav ? ` (${fav.name} ${fav.pct})` : ""}, the chance of each result, expected goals, likely scores, odds and the live score.`;
  return {
    title,
    description,
    alternates: { canonical: `${site.url}${matchPath(m)}` },
    // Matches with no prediction or only thin data stay out of Google, so it judges the site by its stronger pages.
    ...(worthIndexing(c) ? {} : { robots: { index: false, follow: true } }),
  };
}

/** The most likely result before kick-off, for titles and the "prediction vs result" box. */
function favourite(c: { home: number; draw: number; away: number }, home: string, away: string) {
  const [side, p] = c.home >= c.away && c.home >= c.draw ? (["home", c.home] as const) : c.away >= c.draw ? (["away", c.away] as const) : (["draw", c.draw] as const);
  return { side, name: side === "home" ? `${home} win` : side === "away" ? `${away} win` : "a draw", pct: pct(p) };
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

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
  // The written preview: the same chances in sentences, with a confidence badge from how much history the ratings rest on.
  const preview = await matchPreview(m.id);
  // Signed-in members can also keep their own picks here (null for visitors, who just see the chances).
  const me = await getCurrentUser();
  const saved = me ? await pickFor(me.id, m.id) : null;
  // One clock reading for the whole render (never Date.now() inline: that makes the render impure).
  const now = clockNow();
  // Corners and shots expected (8 big leagues; null elsewhere or without enough history).
  const corners = m.sport.toLowerCase() === "football" ? await statsForFixture({ league: m.league, home: m.home, away: m.away, starts_at: m.startsAt }).catch(() => null) : null;
  // Badges, countdown, form and positions from the scores data (football only; null when it doesn't cover the match).
  const header = m.sport.toLowerCase() === "football" ? await headerForFixture({ home: m.home, away: m.away, startsAt: m.startsAt }).catch(() => null) : null;
  // One address per match: an old or mistyped name part redirects to the right one.
  if (`/matches/${slug}` !== matchPath(m)) permanentRedirect(matchPath(m));
  const related = await relatedMatches(m).catch(() => []);
  const fav = c ? favourite(c, m.home, m.away) : null;
  const final = m.status === "settled" && m.score ? m.score.split("–").map(Number) : null;
  const actual = final ? (final[0]! > final[1]! ? "home" : final[0]! < final[1]! ? "away" : "draw") : null;
  const day = lagosDay(Date.parse(m.startsAt));
  // Form and table, in words, where the scores data covers the match (facts specific to this game, not template text).
  const formWords = (side: { name: string; form: { r: "W" | "D" | "L" }[]; position: number | null }, label: string) => {
    const w = side.form.filter((x) => x.r === "W").length, d = side.form.filter((x) => x.r === "D").length, l = side.form.filter((x) => x.r === "L").length;
    const parts = [side.position ? `${ordinal(side.position)} in the table` : null, side.form.length ? `${w} win${w === 1 ? "" : "s"}, ${d} draw${d === 1 ? "" : "s"} and ${l} defeat${l === 1 ? "" : "s"} in their last ${side.form.length}` : null].filter(Boolean);
    return parts.length ? `${label} ${parts.join(", with ")}` : null;
  };
  const formParts = header ? [formWords(header.home, `${m.home} come in`), formWords(header.away, `${m.away} sit`)].filter(Boolean) : [];
  const formLine = formParts.length ? `${formParts.join("; ")}.` : "";
  const pick = c ? (c.home >= c.away && c.home >= c.draw ? `${m.home} to win` : c.away >= c.draw ? `${m.away} to win` : "Draw") : null;
  // Google's Event fields we can fill truthfully. The stadium address isn't in our data, so "location" names the competition
  // only (an address we don't know is never made up).
  const jsonLd = {
    "@context": "https://schema.org", "@type": "SportsEvent", name: `${m.home} vs ${m.away}`, startDate: m.startsAt, sport: m.sport,
    description: `${m.home} vs ${m.away} (${m.league}): kick-off time, win/draw/loss chances from the Wealthora AI, odds and live score.`,
    image: [`${site.url}/opengraph-image.png`],
    eventStatus: m.status === "void" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    organizer: { "@type": "SportsOrganization", name: m.league },
    homeTeam: { "@type": "SportsTeam", name: m.home }, awayTeam: { "@type": "SportsTeam", name: m.away }, location: { "@type": "Place", name: m.league },
    url: `${site.url}${matchPath(m)}`,
  };

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mx-auto flex max-w-190 flex-col gap-6">
        <nav aria-label="Breadcrumb" className="flex flex-wrap gap-x-2 text-sm">
          <Link href="/matches" prefetch={false}>Matches</Link>
          <span aria-hidden>›</span>
          <Link href={`/results/${day}`} prefetch={false}>{new Date(m.startsAt).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" })}</Link>
          <span aria-hidden>›</span>
          <span className="text-muted">{m.home} vs {m.away}</span>
        </nav>
        {/* The scores-app header (countdown, badges, form, positions, chances) when the scores data has this match; the plain one otherwise. */}
        {/* The scores-app header shows the teams in its own design; the page still needs one main heading for Google. */}
        {header && <h1 className="sr-only">{m.home} vs {m.away} prediction and odds</h1>}
        {header ? <MatchHeader h={header} chances={c ? { home: c.home, draw: c.draw, away: c.away } : null} /> : (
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
        )}

        {m.stream ? (
          <LivePlayer stream={m.stream} title={`${m.home} v ${m.away} live`} membersOnly={(await getSettings()).liveVideoMembersOnly} memberHref={`/dashboard/match/${m.id}`} />
        ) : m.hasVideo ? (
          <p className="m-0 rounded-2xl border border-orange bg-card p-4 text-center text-sm font-semibold">📺 Live video of this match starts here 30 minutes before kick-off.</p>
        ) : null}

        {corners && <CornersCard p={corners} home={m.home} away={m.away} />}

        {fav && final && actual && (
          <div className={`flex flex-col gap-1 rounded-2xl border p-5 ${fav.side === actual ? "border-success" : "border-line"} bg-card`}>
            <strong className="text-lg">Our prediction vs the result</strong>
            <p className="m-0 text-sm text-body">
              Before kick-off our model made <strong>{fav.name}</strong> the most likely result ({fav.pct}). It finished{" "}
              <strong>
                {m.home} {m.score} {m.away}
              </strong>
              : {fav.side === actual ? "the prediction was right." : "the prediction was wrong this time. Our model is often wrong; that's football."}
            </p>
            {c && (
              <p className="m-0 text-xs text-muted">
                Over 2.5 goals: we gave {pct(c.over25)}, and the match had {final[0]! + final[1]!} goal{final[0]! + final[1]! === 1 ? "" : "s"}. Both teams to score: we gave {pct(c.btts)},{" "}
                {final[0]! > 0 && final[1]! > 0 ? "and both scored" : "and they didn't both score"}.
              </p>
            )}
          </div>
        )}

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
            {preview?.facts.rated && (
              <p className="m-0 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span
                  className={`rounded-full border px-2 py-0.5 font-semibold ${
                    preview.facts.confidenceLabel === "high"
                      ? "border-success text-success"
                      : preview.facts.confidenceLabel === "medium"
                        ? "border-orange text-orange"
                        : "border-line text-muted"
                  }`}
                >
                  {preview.facts.confidenceLabel === "high" ? "Good data" : preview.facts.confidenceLabel === "medium" ? "Some data" : "Thin data"}
                </span>
                {confidenceNote(preview.facts.confidenceLabel)}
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
            {preview && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Bar label="Over 1.5 goals" p={preview.facts.totals.over15} />
                <Bar label="Over 3.5 goals" p={preview.facts.totals.over35} />
                <Bar label={`${m.home} to score`} p={preview.facts.teamTotals.homeOver05} />
                <Bar label={`${m.away} to score`} p={preview.facts.teamTotals.awayOver05} />
              </div>
            )}
            <p className="m-0 text-sm text-body">
              Most likely scores: <strong>{c.likely.join(" · ")}</strong>
            </p>
            {preview && (
              <div className="flex flex-col gap-2 rounded-lg border border-line bg-field p-4">
                <strong className="text-sm">Our read on this match</strong>
                {preview.paragraphs.map((line) => (
                  <p key={line} className="m-0 text-sm text-body">
                    {line}
                  </p>
                ))}
                {formLine && <p className="m-0 text-sm text-body">{formLine}</p>}
              </div>
            )}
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
                {Date.parse(m.startsAt) <= now ? "Odds before kick-off" : "Odds"}: {m.home} {formatOdds(odds["1x2:home"]!)} · Draw {formatOdds(odds["1x2:draw"]!)} · {m.away} {formatOdds(odds["1x2:away"]!)}
              </p>
            )}
          </div>
        ) : (
          <p className="m-0 rounded-2xl border border-line bg-card p-6 text-body">The prediction for this match appears once its odds are available.</p>
        )}

        {preview && me && (
          <SavePicks
            fixtureId={m.id}
            options={pickOptions(preview.facts, m.home, m.away)}
            mine={(saved?.picks ?? []).map((k) => `${k.market}:${k.outcome}`)}
            locked={Date.parse(m.startsAt) <= now || m.status === "settled"}
          />
        )}

        {m.status !== "settled" && m.status !== "void" && (
          <div>
            <RemindButton fixtureId={m.id} signedIn={Boolean(me)} following={me ? await isFollowing(me.id, m.id) : false} />
          </div>
        )}

        {c && !(await aiOff("assistant")) && <MatchAsk fixtureId={m.id} home={m.home} away={m.away} />}

        {related.length > 0 && (
          <nav aria-label="More matches" className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-5">
            <strong>More {m.league} and other matches</strong>
            <ul className="m-0 grid list-none gap-1 p-0 sm:grid-cols-2">
              {related.map((x) => (
                <li key={x.id}>
                  <Link href={matchPath(x)} prefetch={false} className="text-sm">
                    {x.home} {x.score ?? "vs"} {x.away}
                  </Link>
                  <span className="text-xs text-muted"> · {x.league}</span>
                </li>
              ))}
            </ul>
            <Link href={`/results/${day}`} prefetch={false} className="w-fit text-sm font-semibold">
              All matches on this day →
            </Link>
          </nav>
        )}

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
