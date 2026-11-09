/**
 * Public match pages (no sign-in): the list of football matches (live scores, today, upcoming, latest results) and one page per
 * match with the model's chances (from the match's prices, the same model as Bet Builder and AI Tips). They exist so people
 * searching "Arsenal vs Chelsea prediction" or "live scores" find the site. Demo and test fixtures never show.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, listAll, Q, type Row } from "./appwrite.ts";
import { isDemoFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { engineTuning, leagueCode, leagueModel, modelGoals, predict, type EnginePrediction } from "./engine.ts";
import type { LeagueModel } from "../lib/ratings.ts";
import { previewFacts, writePreview, type PreviewFacts } from "./preview.ts";

/** The fitted ratings for a league name (or null where we don't cover it), for the confidence badge and rest days. */
const leagueModelOf = (league: string): Promise<LeagueModel | null> => {
  const code = leagueCode(league);
  return code ? leagueModel(code).catch(() => null) : Promise.resolve(null);
};

export type PublicMatch = {
  id: string; slug: string; sport: string; league: string; home: string; away: string; startsAt: string; status: string;
  live: { home: number; away: number; note: string | null } | null; score: string | null;
  /** The live video player address, while it can be watched (from 30 minutes before kick-off until the result is in). */
  stream: string | null;
  /** The match has live video (shown from 30 minutes before kick-off). */
  hasVideo: boolean;
  /** 2.5 h past kick-off: played, even if its result (some leagues' free results come days later) isn't in yet. */
  played: boolean;
};

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60);
export const matchSlug = (f: { home: string; away: string }) => `${slugify(f.home)}-vs-${slugify(f.away)}`;
export const matchPath = (m: { id: string; slug: string }) => `/matches/${m.id}-${m.slug}`;
const shown = (f: FixtureRow) => f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check";

function view(f: Row<FixtureRow>): PublicMatch {
  // The live score shows whenever one has been entered, whether or not in-play betting is on.
  const live = f.live_home != null && f.live_away != null && (f.status === "open" || f.status === "closed") ? { home: f.live_home, away: f.live_away, note: f.live_note ?? null } : null;
  return {
    id: f.$id, slug: matchSlug(f), sport: f.sport, league: f.league, home: f.home, away: f.away, startsAt: f.starts_at, status: f.status, live,
    score: f.status === "settled" && f.home_score != null ? `${f.home_score}–${f.away_score}` : null,
    stream: f.stream_url && (f.status === "open" || f.status === "closed") && Date.parse(f.starts_at) - 30 * 60_000 <= Date.now() && Date.now() - Date.parse(f.starts_at) < 4 * 3_600_000 ? f.stream_url : null,
    hasVideo: Boolean(f.stream_url) && f.status !== "settled" && f.status !== "void",
    played: Date.now() - Date.parse(f.starts_at) > 2.5 * 3_600_000,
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
/** Football by default (the public match pages); `allSports` for the developer API. */
export async function publicMatches(now = Date.now(), daysBack = 1, daysAhead = 3, opts: { allSports?: boolean } = {}): Promise<PublicMatch[]> {
  const rows = await listAll<FixtureRow>("fixtures", [
    Q.gt("starts_at", new Date(now - daysBack * 86_400_000).toISOString()), Q.lt("starts_at", new Date(now + daysAhead * 86_400_000).toISOString()), Q.asc("starts_at"), Q.limit(1500),
  ]);
  const keep = opts.allSports ? (f: FixtureRow) => !isDemoFixture(f) && f.league !== "Engine Check" : shown;
  return rows.filter(keep).filter((f) => f.status !== "void").map(view);
}

export type MatchChances = { home: number; draw: number; away: number; over25: number; btts: number; xgHome: number; xgAway: number; likely: string[] };
export type MatchEngine = { market: { home: number; draw: number; away: number; over25: number } | null; model: { home: number; draw: number; away: number; over25: number; xgHome: number; xgAway: number } | null; value: EnginePrediction["value"] };

/** The written preview and confidence for a match, for the match page and the API. */
export type MatchPreview = { facts: PreviewFacts; paragraphs: string[] };

export async function matchPreview(id: string): Promise<MatchPreview | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const f = await get<FixtureRow>("fixtures", id);
  if (!f || !shown(f)) return null;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", id), Q.limit(500)]);
  const odds: Record<string, number> = {};
  for (const s of sels) if (s.odds > 100) odds[`${s.market}:${s.outcome}`] = s.odds;
  const p = predict(odds, null, { weight: 0, value: false });
  if (!p) return null;
  // The model's ratings (where it covers the league) only add the confidence badge and rest days; the chances come from the prices.
  const league = await leagueModelOf(f.league).catch(() => null);
  const kickoff = Date.parse(f.starts_at);
  const facts = previewFacts({ lh: p.goals.lh, la: p.goals.la }, league, f.home, f.away, kickoff);
  return { facts, paragraphs: writePreview(facts, f.home, f.away) };
}

export async function publicMatch(id: string): Promise<{ match: PublicMatch; chances: MatchChances | null; odds: Record<string, number>; engine: MatchEngine | null } | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return null;
  const f = await get<FixtureRow>("fixtures", id);
  if (!f || !shown(f)) return null;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", id), Q.limit(500)]);
  const odds: Record<string, number> = {};
  for (const s of sels) if (s.odds > 100) odds[`${s.market}:${s.outcome}`] = s.odds;
  // The prediction engine: the bookmakers' view blended with our own team-strength model (where it covers the league).
  const mg = await modelGoals(f.league, f.home, f.away, Date.parse(f.starts_at)).catch(() => null);
  const p = predict(odds, mg, await engineTuning().catch(() => undefined));
  let chances: MatchChances | null = null, engine: MatchEngine | null = null;
  if (p) {
    chances = {
      home: p.blend.home, draw: p.blend.draw, away: p.blend.away, over25: p.blend.over25, btts: p.blend.btts, xgHome: p.goals.lh, xgAway: p.goals.la,
      likely: p.blend.likely.map((x) => `${x.score.replace("-", "–")} (${Math.round(x.chance * 100)}%)`),
    };
    engine = {
      market: p.market && { home: p.market.home, draw: p.market.draw, away: p.market.away, over25: p.market.over25 },
      model: p.model && mg ? { home: p.model.home, draw: p.model.draw, away: p.model.away, over25: p.model.over25, xgHome: mg.lh, xgAway: mg.la } : null,
      value: p.value,
    };
  }
  return { match: view(f), chances, odds, engine };
}
