import { upcomingPredictions } from "@/server/engine";
import { fullMarkets } from "@/lib/ratings";
import { fitGoals } from "@/lib/builder";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const p3 = (perMille: number | null) => (perMille === null ? null : Math.round(perMille) / 1000);
const o2 = (x100: number | null) => (x100 === null ? null : x100 / 100);

/**
 * GET /api/v1/predictions: every upcoming football match in the next 48 hours with the engine's full prediction: the published
 * chances (blend), the bookmakers' view, our model's view, current prices and the value pick if any.
 *
 * Query: `markets=1` adds the wider set (double chance, the 1.5 / 2.5 / 3.5 goals lines, both teams to score, team totals and
 * the likeliest scores), `minEdge=0.05` returns only matches with a value candidate of at least that edge, and `league=` filters
 * by league name.
 */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const url = new URL(request.url);
  const withMarkets = url.searchParams.get("markets") === "1";
  const minEdge = Number(url.searchParams.get("minEdge"));
  const league = url.searchParams.get("league");
  let rows = await upcomingPredictions();
  if (league) rows = rows.filter((r) => r.league.toLowerCase().includes(league.toLowerCase()));
  if (Number.isFinite(minEdge) && minEdge > 0) rows = rows.filter((r) => r.value_edge != null && r.value_edge >= minEdge * 1000);
  const edge = (perMille: number | null) => (perMille === null ? null : Math.round(perMille) / 1000);
  return json({
    predictions: rows.map((r) => ({
      id: r.id, league: r.league, home: r.home, away: r.away, kickoff: r.starts_at,
      chances: { homeWin: p3(r.b_home), draw: p3(r.b_draw), awayWin: p3(r.b_away), over25Goals: p3(r.b_over) },
      bookmakers: { homeWin: p3(r.m_home), draw: p3(r.m_draw), awayWin: p3(r.m_away), over25Goals: p3(r.m_over) },
      model: r.mo_home === null ? null : { homeWin: p3(r.mo_home), draw: p3(r.mo_draw), awayWin: p3(r.mo_away), over25Goals: p3(r.mo_over) },
      odds: { home: o2(r.odds_home), draw: o2(r.odds_draw), away: o2(r.odds_away), over25: o2(r.odds_over), under25: o2(r.odds_under) },
      value: r.value ? { pick: r.value, odds: o2(r.value_odds), edge: edge(r.value_edge) } : null,
      // The wider markets come from the same published chances, so they agree with the 1X2 / 2.5 figures above: we refit
      // expected goals from the blend, then read every market off that one score grid.
      ...(withMarkets && r.b_home != null && r.b_over != null
        ? (() => {
            const odds = { home: r.odds_home ?? 150, draw: r.odds_draw ?? 340, away: r.odds_away ?? 500 };
            const goals = fitGoals(odds, r.odds_over && r.odds_under ? { over: r.odds_over, under: r.odds_under } : null);
            const fm = fullMarkets(goals);
            return {
              markets: {
                doubleChance: { homeOrDraw: fm.doubleChance["1x"], homeOrAway: fm.doubleChance["12"], drawOrAway: fm.doubleChance["x2"] },
                goals: { over15: fm.totals.over15, over25: fm.totals.over25, over35: fm.totals.over35, under25: fm.totals.under25 },
                bothTeamsToScore: { yes: fm.btts.yes, no: fm.btts.no },
                teamTotals: { homeToScore: fm.teamTotals.homeOver05, awayToScore: fm.teamTotals.awayOver05 },
                likelyScores: fm.correctScore.slice(0, 5).map((x) => ({ score: x.score, chance: x.chance })),
              },
            };
          })()
        : {}),
    })),
    count: rows.length,
    note: "Predictions, not guarantees. A value pick means our blend rates the outcome above its price; it still loses often. 18+.",
  });
}
