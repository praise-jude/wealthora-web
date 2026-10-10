/**
 * Wealthora's own football model: team strengths learned from results, independent of bookmaker prices.
 *
 * Each team has an attack (α) and a defence (β) rating; expected goals are
 *   home: cH · α_home · β_away      away: cA · α_away · β_home
 * where cH / cA are the league's home and away scoring rates. Ratings are fitted by Maher's iterative method on past matches,
 * weighted so recent games count more (half-life HALF_LIFE_DAYS), and shrunk towards a starting value with PRIOR_GAMES
 * pseudo-matches so a team with few games isn't over-read. Teams that only appeared recently (promoted) start a little weaker.
 * Scores then follow two Poisson distributions with the Dixon-Coles correction for 0-0, 1-0, 0-1 and 1-1 (draws are a bit more
 * common than plain Poisson says). From the score grid come every market's chances.
 *
 * Plain TypeScript, no imports: runs on the server, in scripts and in tests.
 */
export type PastMatch = { home: string; away: string; hg: number; ag: number; at: number };
export type TeamRating = { att: number; def: number; games: number };
export type LeagueModel = { teams: Map<string, TeamRating>; cH: number; cA: number; fittedAt: number; matches: number };

export const HALF_LIFE_DAYS = 240;
const PRIOR_GAMES = 4;
const NEWCOMER = { att: 0.85, def: 1.15 };
const RHO = -0.07;
const DAY = 86_400_000;

/** Fit a league's ratings from matches played before `asOf`. Null with too little data. */
export type FitOptions = { halfLifeDays?: number; priorGames?: number; newcomer?: { att: number; def: number } };
export function fitLeague(all: PastMatch[], asOf: number, opt: FitOptions = {}): LeagueModel | null {
  const HALF = opt.halfLifeDays ?? HALF_LIFE_DAYS, PRIOR = opt.priorGames ?? PRIOR_GAMES, NEW = opt.newcomer ?? NEWCOMER;
  const ms = all.filter((m) => m.at < asOf && Number.isFinite(m.hg) && Number.isFinite(m.ag));
  if (ms.length < 40) return null;
  const w = ms.map((m) => Math.pow(0.5, (asOf - m.at) / (HALF * DAY)));
  const names = [...new Set(ms.flatMap((m) => [m.home, m.away]))];
  const first = new Map<string, number>();
  for (const m of ms) for (const t of [m.home, m.away]) first.set(t, Math.min(first.get(t) ?? Infinity, m.at));
  const latest = Math.max(...ms.map((m) => m.at));
  // Teams first seen in the last 150 days (promoted, or new to the data) are shrunk towards a weaker start.
  const target = new Map(names.map((t) => [t, latest - first.get(t)! < 150 * DAY ? NEW : { att: 1, def: 1 }]));
  const att = new Map(names.map((t) => [t, 1])), def = new Map(names.map((t) => [t, 1]));
  let sw = 0, sh = 0, sa = 0;
  ms.forEach((m, i) => { sw += w[i]!; sh += w[i]! * m.hg; sa += w[i]! * m.ag; });
  let cH = sh / sw, cA = sa / sw;
  const g = (cH + cA) / 2;

  for (let it = 0; it < 30; it++) {
    const aNum = new Map<string, number>(), aDen = new Map<string, number>(), dNum = new Map<string, number>(), dDen = new Map<string, number>();
    const add = (map: Map<string, number>, k: string, v: number) => map.set(k, (map.get(k) ?? 0) + v);
    ms.forEach((m, i) => {
      const wi = w[i]!;
      add(aNum, m.home, wi * m.hg); add(aDen, m.home, wi * cH * def.get(m.away)!);
      add(aNum, m.away, wi * m.ag); add(aDen, m.away, wi * cA * def.get(m.home)!);
      add(dNum, m.home, wi * m.ag); add(dDen, m.home, wi * cA * att.get(m.away)!);
      add(dNum, m.away, wi * m.hg); add(dDen, m.away, wi * cH * att.get(m.home)!);
    });
    for (const t of names) {
      const tg = target.get(t)!;
      att.set(t, (aNum.get(t)! + PRIOR * g * tg.att) / (aDen.get(t)! + PRIOR * g));
      def.set(t, (dNum.get(t)! + PRIOR * g * tg.def) / (dDen.get(t)! + PRIOR * g));
    }
    // Keep the average team at 1 so cH / cA stay the league's scoring rates.
    const ma = names.reduce((s, t) => s + att.get(t)!, 0) / names.length, md = names.reduce((s, t) => s + def.get(t)!, 0) / names.length;
    for (const t of names) { att.set(t, att.get(t)! / ma); def.set(t, def.get(t)! / md); }
    let eh = 0, ea = 0;
    ms.forEach((m, i) => { eh += w[i]! * att.get(m.home)! * def.get(m.away)!; ea += w[i]! * att.get(m.away)! * def.get(m.home)!; });
    cH = sh / eh; cA = sa / ea;
  }
  const games = new Map<string, number>();
  for (const m of ms) for (const t of [m.home, m.away]) games.set(t, (games.get(t) ?? 0) + 1);
  return { teams: new Map(names.map((t) => [t, { att: att.get(t)!, def: def.get(t)!, games: games.get(t)! }])), cH, cA, fittedAt: asOf, matches: ms.length };
}

/** Expected goals for a match between two rated teams (unknown team: null). */
export function expectedGoals(model: LeagueModel, home: string, away: string): { lh: number; la: number } | null {
  const h = model.teams.get(home), a = model.teams.get(away);
  if (!h || !a) return null;
  return { lh: model.cH * h.att * a.def, la: model.cA * a.att * h.def };
}

const pois = (k: number, l: number) => { let p = Math.exp(-l); for (let i = 1; i <= k; i++) p *= l / i; return p; };

/** Chances of the main markets from expected goals (Dixon-Coles corrected score grid, 0–10 goals each). */
export function marketChances(g: { lh: number; la: number }, rho = RHO) {
  let home = 0, draw = 0, away = 0, over25 = 0, btts = 0, total = 0;
  const scores: [string, number][] = [];
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
    let p = pois(i, g.lh) * pois(j, g.la);
    if (i === 0 && j === 0) p *= 1 - g.lh * g.la * rho;
    else if (i === 0 && j === 1) p *= 1 + g.lh * rho;
    else if (i === 1 && j === 0) p *= 1 + g.la * rho;
    else if (i === 1 && j === 1) p *= 1 - rho;
    total += p;
    if (i > j) home += p; else if (i === j) draw += p; else away += p;
    if (i + j > 2) over25 += p;
    if (i > 0 && j > 0) btts += p;
    scores.push([`${i}-${j}`, p]);
  }
  return {
    home: home / total, draw: draw / total, away: away / total, over25: over25 / total, btts: btts / total,
    likely: scores.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([s, p]) => ({ score: s, chance: p / total })),
  };
}

/** Blend the market's expected goals with the model's (log-linear, `weight` = the model's share). */
export const blendGoals = (market: { lh: number; la: number }, model: { lh: number; la: number }, weight: number) => ({
  lh: Math.exp((1 - weight) * Math.log(market.lh) + weight * Math.log(model.lh)),
  la: Math.exp((1 - weight) * Math.log(market.la) + weight * Math.log(model.la)),
});

/** Scores of a 1X2 forecast against the result: log loss (lower is better) and Brier score (lower is better). */
export function score1x2(p: { home: number; draw: number; away: number }, result: "home" | "draw" | "away") {
  const o = { home: result === "home" ? 1 : 0, draw: result === "draw" ? 1 : 0, away: result === "away" ? 1 : 0 };
  return {
    logLoss: -Math.log(Math.max(1e-6, p[result])),
    brier: (p.home - o.home) ** 2 + (p.draw - o.draw) ** 2 + (p.away - o.away) ** 2,
    hit: (["home", "draw", "away"] as const).reduce((b, k) => (p[k] > p[b] ? k : b), "home" as "home" | "draw" | "away") === result,
  };
}

/**
 * Walk-forward test: for each week of matches from `from`, fit only on earlier matches and predict that week. Compares the model
 * with the "base rates" forecast (the league's home/draw/away shares so far), which any model must beat to be worth anything.
 */
export function backtest(all: PastMatch[], from: number, opt: FitOptions = {}) {
  const ms = [...all].sort((a, b) => a.at - b.at);
  const test = ms.filter((m) => m.at >= from);
  const sums = { n: 0, ll: 0, br: 0, hit: 0, baseLl: 0, baseBr: 0, baseHit: 0, overLl: 0 };
  let cut = -Infinity, model: LeagueModel | null = null;
  for (const m of test) {
    // Refit once a week.
    if (m.at - cut > 7 * DAY) { cut = m.at - 6 * 3_600_000; model = fitLeague(ms, cut, opt); }
    const g = model && expectedGoals(model, m.home, m.away);
    if (!g) continue;
    const before = ms.filter((x) => x.at < cut);
    const base = { home: before.filter((x) => x.hg > x.ag).length / before.length, draw: before.filter((x) => x.hg === x.ag).length / before.length, away: before.filter((x) => x.hg < x.ag).length / before.length };
    const result = m.hg > m.ag ? "home" : m.hg === m.ag ? "draw" : "away";
    const c = marketChances(g), s = score1x2(c, result), b = score1x2(base, result);
    sums.n++; sums.ll += s.logLoss; sums.br += s.brier; sums.hit += Number(s.hit); sums.baseLl += b.logLoss; sums.baseBr += b.brier; sums.baseHit += Number(b.hit);
    sums.overLl += -Math.log(Math.max(1e-6, m.hg + m.ag > 2 ? c.over25 : 1 - c.over25));
  }
  const n = sums.n || 1;
  return {
    matches: sums.n, logLoss: sums.ll / n, brier: sums.br / n, hitRate: sums.hit / n,
    baseLogLoss: sums.baseLl / n, baseBrier: sums.baseBr / n, baseHitRate: sums.baseHit / n, over25LogLoss: sums.overLl / n,
  };
}
