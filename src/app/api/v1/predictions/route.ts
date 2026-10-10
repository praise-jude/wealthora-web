import { upcomingPredictions } from "@/server/engine";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const p3 = (perMille: number | null) => (perMille === null ? null : Math.round(perMille) / 1000);
const o2 = (x100: number | null) => (x100 === null ? null : x100 / 100);

/**
 * GET /api/v1/predictions: every upcoming football match in the next 48 hours with the engine's full prediction: the published
 * chances (blend), the bookmakers' view, our model's view, current prices and the value pick if any.
 */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const rows = await upcomingPredictions();
  return json({
    predictions: rows.map((r) => ({
      id: r.id, league: r.league, home: r.home, away: r.away, kickoff: r.starts_at,
      chances: { homeWin: p3(r.b_home), draw: p3(r.b_draw), awayWin: p3(r.b_away), over25Goals: p3(r.b_over) },
      bookmakers: { homeWin: p3(r.m_home), draw: p3(r.m_draw), awayWin: p3(r.m_away), over25Goals: p3(r.m_over) },
      model: r.mo_home === null ? null : { homeWin: p3(r.mo_home), draw: p3(r.mo_draw), awayWin: p3(r.mo_away), over25Goals: p3(r.mo_over) },
      odds: { home: o2(r.odds_home), draw: o2(r.odds_draw), away: o2(r.odds_away), over25: o2(r.odds_over), under25: o2(r.odds_under) },
      value: r.value ? { pick: r.value, odds: o2(r.value_odds), edge: p3(r.value_edge) } : null,
    })),
    note: "Predictions, not guarantees. A value pick means our blend rates the outcome above its price; it still loses often. 18+.",
  });
}
