import { publicMatches } from "@/server/matchpages";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/sports/scores[?days=1&sport=Basketball]: results and live scores from the last `days` (0–3) and fixtures for the
 * next 3 days, every sport we offer (football, basketball, tennis — score in sets —, ice hockey, American football, MMA, boxing).
 */
export async function GET(request: Request) {
  const g = await guard(request, "sports");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const days = Math.min(3, Math.max(0, Number(u.get("days") ?? "1") || 0));
  const sport = u.get("sport")?.toLowerCase();
  const ms = (await publicMatches(Date.now(), days, 3, { allSports: true })).filter((m) => !sport || m.sport.toLowerCase() === sport);
  return json({ matches: ms.map((m) => ({ id: m.id, sport: m.sport, league: m.league, home: m.home, away: m.away, kickoff: m.startsAt, status: m.status, live: m.live, score: m.score })) });
}
