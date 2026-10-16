import { ELO_MIN_GAMES, ELO_SPORTS } from "@/lib/elo";
import { eloTables } from "@/server/eloratings";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/rankings[?sport=Basketball&group=NBA]: our ratings tables (Elo, 1500 = average), best first. Groups: one per league
 * ("Basketball:NBA", "Ice Hockey:NHL", "American Football:NFL") and per tennis tour ("Tennis:ATP", "Tennis:WTA").
 * "rated" is true once a side has 10+ results on our site (before that its rating is still settling).
 */
export async function GET(request: Request) {
  const g = await guard(request, "rankings");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const sport = u.get("sport")?.toLowerCase(), group = u.get("group")?.toLowerCase();
  const tables = await eloTables();
  const out = [...tables.entries()]
    .filter(([key]) => (!sport || key.toLowerCase().startsWith(`${sport}:`)) && (!group || key.toLowerCase().endsWith(`:${group}`)))
    .map(([key, t]) => ({
      group: key, sport: key.split(":")[0], games: t.games,
      table: [...t.ratings.entries()].sort((a, b) => b[1].r - a[1].r).map(([name, r], i) => ({ rank: i + 1, name, rating: Math.round(r.r), games: r.n, rated: r.n >= ELO_MIN_GAMES })),
    }));
  return json({ sports: Object.keys(ELO_SPORTS), groups: out });
}
