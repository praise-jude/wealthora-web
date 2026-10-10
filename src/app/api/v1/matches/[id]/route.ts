import { publicMatch } from "@/server/matchpages";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** GET /api/v1/matches/{id}: one match with the model's chances, expected goals and likely scores. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const r = await publicMatch((await params).id);
  if (!r) return json({ error: "Match not found." }, 404);
  const c = r.chances;
  return json({
    match: { id: r.match.id, league: r.match.league, home: r.match.home, away: r.match.away, kickoff: r.match.startsAt, status: r.match.status, live: r.match.live, score: r.match.score },
    prediction: c
      ? { homeWin: r3(c.home), draw: r3(c.draw), awayWin: r3(c.away), over25Goals: r3(c.over25), bothTeamsScore: r3(c.btts), expectedGoals: { home: r2(c.xgHome), away: r2(c.xgAway) }, likelyScores: c.likely }
      : null,
    // How the prediction was made: the bookmakers' view (margin removed), our own team-strength model, and the value pick if any.
    engine: r.engine
      ? {
          market: r.engine.market && { homeWin: r3(r.engine.market.home), draw: r3(r.engine.market.draw), awayWin: r3(r.engine.market.away), over25Goals: r3(r.engine.market.over25) },
          model: r.engine.model && { homeWin: r3(r.engine.model.home), draw: r3(r.engine.model.draw), awayWin: r3(r.engine.model.away), over25Goals: r3(r.engine.model.over25), expectedGoals: { home: r2(r.engine.model.xgHome), away: r2(r.engine.model.xgAway) } },
          value: r.engine.value && { pick: r.engine.value.pick, odds: r.engine.value.odds / 100, edge: r3(r.engine.value.edge) },
        }
      : null,
    note: "Predictions, not guarantees. 18+.",
  });
}
