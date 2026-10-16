import { ELO_SPORTS, eloChance } from "@/lib/elo";
import { eloTables } from "@/server/eloratings";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/rankings/match?sport=Basketball&league=NBA&home=Boston Celtics&away=Miami Heat: each side's win chance from our ratings. */
export async function GET(request: Request) {
  const g = await guard(request, "rankings");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const sport = Object.keys(ELO_SPORTS).find((s) => s.toLowerCase() === (u.get("sport") ?? "").toLowerCase().trim());
  if (!sport) return json({ error: `sport must be one of: ${Object.keys(ELO_SPORTS).join(", ")}.` }, 400);
  const league = (u.get("league") ?? "").trim(), home = (u.get("home") ?? "").trim().slice(0, 80), away = (u.get("away") ?? "").trim().slice(0, 80);
  if (!league || !home || !away) return json({ error: "Send league, home and away (tennis: league is the tournament, e.g. ATP Paris)." }, 400);
  const p = eloChance(await eloTables(), sport, league, home, away);
  if (p === null) return json({ error: "Not enough results yet for one of those sides (each needs 10+ on our site). Check the names against /api/v1/rankings." }, 404);
  return json({ sport, league, home, away, chances: { home: +p.toFixed(4), away: +(1 - p).toFixed(4) } });
}
