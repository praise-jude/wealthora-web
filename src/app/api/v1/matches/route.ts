import { publicMatches } from "@/server/matchpages";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/matches: football from yesterday to three days ahead (live scores and results included). */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const ms = await publicMatches();
  return json({ matches: ms.map((m) => ({ id: m.id, league: m.league, home: m.home, away: m.away, kickoff: m.startsAt, status: m.status, live: m.live, score: m.score })) });
}
