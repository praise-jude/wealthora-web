import { publicMatches } from "@/server/matchpages";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/sports/scores[?days=1]: results and live scores from the last `days` (1–3) and fixtures for the next 3 days. */
export async function GET(request: Request) {
  const g = await guard(request, "sports");
  if (!g.ok) return g.res;
  const days = Math.min(3, Math.max(0, Number(new URL(request.url).searchParams.get("days") ?? "1") || 0));
  const ms = await publicMatches(Date.now(), days, 3);
  return json({ matches: ms.map((m) => ({ id: m.id, league: m.league, home: m.home, away: m.away, kickoff: m.startsAt, status: m.status, live: m.live, score: m.score })) });
}
