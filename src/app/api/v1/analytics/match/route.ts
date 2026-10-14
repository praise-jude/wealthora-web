import { fullMarkets } from "@/lib/ratings";
import { MODEL_LEAGUES, modelGoals } from "@/server/engine";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const p3 = (x: number) => Math.round(x * 1000) / 1000;
const deep = (o: unknown): unknown => (typeof o === "number" ? p3(o) : Array.isArray(o) ? o.map(deep) : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)])) : o);

/**
 * GET /api/v1/analytics/match?league=PL&home=Arsenal&away=Chelsea: our model's expected goals for any pairing in a rated
 * league and the chances in every market (1X2, double chance, draw no bet, both teams to score, goal lines, team totals,
 * likeliest scores). Team names as in /api/v1/analytics/teams. Model only (no bookmaker prices).
 */
export async function GET(request: Request) {
  const g = await guard(request, "analytics");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const league = MODEL_LEAGUES.find((l) => l.fd === (u.get("league") ?? "").toUpperCase());
  const home = (u.get("home") ?? "").trim(), away = (u.get("away") ?? "").trim();
  if (!league || !home || !away) return json({ error: "Give league=, home= and away= (team names as in /api/v1/analytics/teams)." }, 400);
  const goals = await modelGoals(league.name, home, away, Date.now()).catch(() => null);
  if (!goals) return json({ error: "One of those teams isn't rated in that league. Check the names with /api/v1/analytics/teams." }, 404);
  return json({ league: { code: league.fd, name: league.name }, home, away, expectedGoals: { home: Math.round(goals.lh * 100) / 100, away: Math.round(goals.la * 100) / 100 }, markets: deep(fullMarkets(goals)) });
}
