/**
 * The xG twin of the engine's team-strength model.
 *
 * lib/ratings.ts fits attack/defence ratings on final scores; this fits a second, independent set on expected goals, using the exact
 * same machinery (a PastMatch whose "goals" are xG). Two ratings of the same teams from different evidence, so blending them is a
 * genuine second opinion rather than the same number twice.
 *
 * Why it can be better: a scoreline is mostly noise (about 3-4 goals' worth of signal in a whole match), while xG measures the
 * chances a team actually made. A team that out-shot its opponent 2.1-0.6 and lost 0-1 looks bad on goals and good on xG; over the
 * next few matches the xG reading is usually the one that holds. It is NOT a licence to ignore the market: the engine only gives
 * this model weight where the live record says it helps (see tuneEngine), and it starts at zero like everything else.
 *
 * Falls back cleanly: a league with too little xG history returns null and the engine behaves exactly as before.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { fitLeague, expectedGoals, marketChances, blendGoals, type LeagueModel, type PastMatch } from "../lib/ratings.ts";

/** Matches a league needs before an xG model is worth anything (xG history is shorter than goal history). */
export const XG_MIN_MATCHES = 60;

/** A stored match as the xG model sees it: the same shape, with xG standing in for goals. */
export type XgPastMatch = PastMatch & { xgh: number; xga: number };

/**
 * Read the xG history for one league, newest last, ready to fit. Matches without xG are left out entirely.
 *
 * xgh / xga are stored in thousandths (syncXgHistory writes Math.round(xG * 1000) so they fit an integer column), so
 * divide by 1000 here to get real expected goals before fitting — otherwise the xG ratings come out ~1000x too big and
 * every forecast overflows the market grid to NaN.
 */
export function xgHistory(rows: { home: string; away: string; xgh: number | null; xga: number | null; at: string | Date }[]): PastMatch[] {
  return rows
    .filter((m) => m.xgh != null && m.xga != null)
    .map((m) => ({ home: m.home, away: m.away, hg: m.xgh! / 1000, ag: m.xga! / 1000, at: new Date(m.at).getTime() }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Fit the xG ratings for one league from its xG history, or null with too little data. Same options as the goals model, so the two
 * are directly comparable.
 */
export function fitXgLeague(history: PastMatch[], asOf: number, opt: Parameters<typeof fitLeague>[2] = {}): LeagueModel | null {
  const withXg = history.filter((m) => Number.isFinite(m.hg) && Number.isFinite(m.ag));
  if (withXg.length < XG_MIN_MATCHES) return null;
  return fitLeague(withXg, asOf, opt);
}

/**
 * Blend the goals model's expected goals with the xG model's (`weight` = the xG model's share), log-linearly like the market blend.
 * Either side may be missing, in which case the other is used unchanged.
 */
export const blendModels = (
  goals: { lh: number; la: number } | null,
  xg: { lh: number; la: number } | null,
  weight: number,
): { lh: number; la: number } | null => {
  if (!goals) return xg;
  if (!xg || weight <= 0) return goals;
  return blendGoals(goals, xg, Math.min(1, weight));
};

/**
 * The three forecasts side by side for a fixture, so an admin (and the tuner) can see exactly what each model says: the bookmakers'
 * view, our goals model, and our xG model.
 */
export function compareForecasts(
  market: { lh: number; la: number } | null,
  goals: { lh: number; la: number } | null,
  xg: { lh: number; la: number } | null,
): { market: ReturnType<typeof marketChances> | null; goals: ReturnType<typeof marketChances> | null; xg: ReturnType<typeof marketChances> | null } {
  return {
    market: market ? marketChances(market) : null,
    goals: goals ? marketChances(goals) : null,
    xg: xg ? marketChances(xg) : null,
  };
}

/**
 * Which of the three forecasts has the lowest log loss on matches we already graded: the blunt test of whether the xG model is
 * worth adding. Returns the winner and the margins, so the tuner can require a clear improvement rather than a coin flip.
 */
export function pickBestModel(graded: { result: "home" | "draw" | "away"; market?: { home: number; draw: number; away: number } | null; goals: { home: number; draw: number; away: number } | null; xg: { home: number; draw: number; away: number } | null }[]): {
  matches: number;
  winner: "market" | "goals" | "xg" | null;
  logLoss: { market: number | null; goals: number | null; xg: number | null };
  /** How much better the winner is than the next best (log loss points); null without enough matches. */
  margin: number | null;
} {
  const acc = { market: 0, goals: 0, xg: 0 };
  const n = { market: 0, goals: 0, xg: 0 };
  for (const g of graded) {
    for (const key of ["market", "goals", "xg"] as const) {
      const p = g[key];
      if (!p) continue;
      const s = p.home + p.draw + p.away;
      const chance = Math.max(1e-6, p[g.result] / s);
      acc[key] += -Math.log(chance);
      n[key]++;
    }
  }
  const logLoss = { market: n.market ? acc.market / n.market : null, goals: n.goals ? acc.goals / n.goals : null, xg: n.xg ? acc.xg / n.xg : null };
  const ranked = (Object.entries(logLoss) as [("market" | "goals" | "xg"), number | null][]).filter((e): e is [("market" | "goals" | "xg"), number] => e[1] != null).sort((a, b) => a[1] - b[1]);
  const matches = Math.min(n.market, n.goals);
  if (ranked.length < 2 || matches < XG_MIN_MATCHES) return { matches, winner: null, logLoss, margin: null };
  const margin = ranked[1]![1] - ranked[0]![1];
  return { matches, winner: ranked[0]![0], logLoss, margin };
}

/** The xG model's expected goals for one fixture (null when either team or the league isn't covered). */
export const xgGoals = (model: LeagueModel | null, home: string, away: string, teamIn: (m: LeagueModel, n: string) => string | null): { lh: number; la: number } | null => {
  if (!model) return null;
  const h = teamIn(model, home), a = teamIn(model, away);
  return h && a && h !== a ? expectedGoals(model, h, a) : null;
};
