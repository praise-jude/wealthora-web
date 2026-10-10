/**
 * Public match pages (no sign-in): the list of football matches (live scores, today, upcoming, latest results) and one page per
 * match with the model's chances (from the match's prices, the same model as Bet Builder and AI Tips). They exist so people
 * searching "Arsenal vs Chelsea prediction" or "live scores" find the site. Demo and test fixtures never show.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, listAll, Q, type Row } from "./appwrite.ts";
import { isDemoFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { fitGoals, jointChance } from "../lib/builder.ts";

export type PublicMatch = {
  id: string; slug: string; league: string; home: string; away: string; startsAt: string; status: string;
  live: { home: number; away: number; note: string | null } | null; score: string | null;
  /** The live video player address, while it can be watched (from 30 minutes before kick-off until the result is in). */
  stream: string | null;
  /** The match has live video (shown from 30 minutes before kick-off). */
  hasVideo: boolean;
};

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60);
export const matchSlug = (f: { home: string; away: string }) => `${slugify(f.home)}-vs-${slugify(f.away)}`;
export const matchPath = (m: { id: string; slug: string }) => `/matches/${m.id}-${m.slug}`;
const shown = (f: FixtureRow) => f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check";

function view(f: Row<FixtureRow>): PublicMatch {
  // The live score shows whenever one has been entered, whether or not in-play betting is on.
  const live = f.live_home != null && f.live_away != null && (f.status === "open" || f.status === "closed") ? { home: f.live_home, away: f.live_away, note: f.live_note ?? null } : null;
  return {
    id: f.$id, slug: matchSlug(f), league: f.league, home: f.home, away: f.away, startsAt: f.starts_at, status: f.status, live,
    score: f.status === "settled" && f.home_score != null ? `${f.home_score}–${f.away_score}` : null,
    stream: f.stream_url && (f.status === "open" || f.status === "closed") && Date.parse(f.starts_at) - 30 * 60_000 <= Date.now() && Date.now() - Date.parse(f.starts_at) < 4 * 3_600_000 ? f.stream_url : null,
    hasVideo: Boolean(f.stream_url) && f.status !== "settled" && f.status !== "void",
  };
}

/** Matches being streamed right now (or about to start), for the home page "Live now" section. */
export async function liveStreams(now = Date.now()): Promise<PublicMatch[]> {
  const rows = await listAll<FixtureRow>("fixtures", [
    Q.equal("status", ["open", "closed"]), Q.isNotNull("stream_url"), Q.gt("starts_at", new Date(now - 4 * 3_600_000).toISOString()), Q.lt("starts_at", new Date(now + 30 * 60_000).toISOString()), Q.limit(20),
  ]);
  return rows.filter((f) => !isDemoFixture(f) && f.league !== "Engine Check").map(view).filter((m) => m.stream);
}

/** Football from `days` ago to `ahead` days ahead, soonest first. */
export async function publicMatches(now = Date.now(), daysBack = 1, daysAhead = 3): Promise<PublicMatch[]> {
  const rows = await listAll<FixtureRow>("fixtures", [
    Q.gt("starts_at", new Date(now - daysBack * 86_400_000).toISOString()), Q.lt("starts_at", new Date(now + daysAhead * 86_400_000).toISOString()), Q.asc("starts_at"), Q.limit(1500),
  ]);
  return rows.filter(shown).filter((f) => f.status !== "void").map(view);
}

export type MatchChances = { home: number; draw: number; away: number; over25: number; btts: number; xgHome: number; xgAway: number; likely: string[] };

export async function publicMatch(id: string): Promise<{ match: PublicMatch; chances: MatchChances | null; odds: Record<string, number> } | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const f = await get<FixtureRow>("fixtures", id);
  if (!f || !shown(f)) return null;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", id), Q.limit(500)]);
  const odds: Record<string, number> = {};
  for (const s of sels) if (s.odds > 100) odds[`${s.market}:${s.outcome}`] = s.odds;
  let chances: MatchChances | null = null;
  if (odds["1x2:home"] && odds["1x2:draw"] && odds["1x2:away"]) {
    const ou = odds["ou25:over"] && odds["ou25:under"] ? { over: odds["ou25:over"], under: odds["ou25:under"] } : null;
    const g = fitGoals({ home: odds["1x2:home"], draw: odds["1x2:draw"], away: odds["1x2:away"] }, ou);
    const c = (market: string, outcome: string) => jointChance([{ market, outcome }], g);
    // The three most likely final scores.
    const scores: [string, number][] = [];
    for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) scores.push([`${i}–${j}`, jointChance([{ market: "cs", outcome: `${i}-${j}` }], g)]);
    chances = {
      home: c("1x2", "home"), draw: c("1x2", "draw"), away: c("1x2", "away"), over25: c("ou25", "over"), btts: c("btts", "yes"), xgHome: g.lh, xgAway: g.la,
      likely: scores.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, p]) => `${s} (${Math.round(p * 100)}%)`),
    };
  }
  return { match: view(f), chances, odds };
}
