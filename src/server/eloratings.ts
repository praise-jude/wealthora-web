/**
 * Elo ratings for basketball, ice hockey, American football and tennis, from the results settled on the site (last 400 days).
 * Shared by our own odds (freefeed.ts) and the Power Rankings API. Cached for 10 minutes.
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { forget, listAll, Q, ttl } from "./appwrite.ts";
import type { FixtureRow } from "./betting.ts";
import { ELO_SPORTS, fitElo, type EloTable } from "../lib/elo.ts";

async function load(now: number): Promise<Map<string, EloTable>> {
  const rows = await listAll<FixtureRow>("fixtures", [Q.equal("status", "settled"), Q.equal("sport", Object.keys(ELO_SPORTS)), Q.gt("starts_at", new Date(now - 400 * 86_400_000).toISOString()), Q.limit(5000)]);
  return fitElo(
    rows.filter((f) => f.home_score != null && f.away_score != null).map((f) => ({ sport: f.sport, league: f.league, home: f.home, away: f.away, hs: f.home_score!, as: f.away_score!, at: Date.parse(f.starts_at) })),
  );
}
export const eloTables = (now = Date.now()): Promise<Map<string, EloTable>> => ttl("eloTables", 10 * 60_000, () => load(now));
/** Drop the cache (after new results, so the next read refits). */
export const forgetElo = () => forget("eloTables");
