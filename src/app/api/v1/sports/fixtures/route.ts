import { listOpenFixtures } from "@/server/betting";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/sports/fixtures[?sport=Tennis&league=…&live=1]: every match we offer now (up to 100, live first), with live scores and our
 * current odds per market ("market:outcome" → decimal odds; suspended prices are left out).
 */
export async function GET(request: Request) {
  const g = await guard(request, "sports");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const league = u.get("league")?.toLowerCase();
  const sport = u.get("sport")?.toLowerCase();
  let rows = await listOpenFixtures();
  if (sport) rows = rows.filter((f) => f.sport.toLowerCase() === sport);
  if (league) rows = rows.filter((f) => f.league.toLowerCase().includes(league));
  if (u.get("live") === "1") rows = rows.filter((f) => f.live);
  return json({
    fixtures: rows.map((f) => ({
      id: f.id, sport: f.sport, league: f.league, home: f.home, away: f.away, kickoff: f.startsAt, live: f.live,
      score: f.live && f.liveHome !== null ? { home: f.liveHome, away: f.liveAway, note: f.liveNote } : null,
      odds: Object.fromEntries(Object.entries(f.prices).filter(([, p]) => p.status === "open").map(([k, p]) => [k, p.odds / 100])),
    })),
  });
}
