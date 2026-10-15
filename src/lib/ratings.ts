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
/**
 * att / def: long-run attack and defence (normalised so the average team is 1). games: how many matches this rests on.
 * hadv: this team's own home advantage (normalised so the average team is 1, so the league's cH / cA stay the scoring rates).
 * form: short-run attack / defence versus the long-run expectation over the last FORM_MATCHES games (1 = as expected).
 * last: when this team last played, for the fixture-congestion term.
 */
export type TeamRating = { att: number; def: number; games: number; hadv: number; form: { att: number; def: number }; last: number };
/** formWeight / hadvWeight: how much form and per-team home advantage count in expectedGoals (the ratings keep the raw values). */
export type LeagueModel = { teams: Map<string, TeamRating>; cH: number; cA: number; ha: number; fittedAt: number; matches: number; formWeight?: number; hadvWeight?: number };

export const HALF_LIFE_DAYS = 240;
/** Tuned 2026-10-15 on the walk-forward backtest (was 4): 9 pseudo-games of shrinkage. See scripts/tune-model.ts. */
const PRIOR_GAMES = 9;
const NEWCOMER = { att: 0.85, def: 1.15 };
const RHO = -0.07;
/**
 * How much short-run form and per-team home advantage count in predictions (1 = fully, 0 = not at all). Tuned 2026-10-15 on the
 * walk-forward backtest (scripts/tune-model.ts): form off and home advantage at half strength cut the log loss on 487 unseen
 * matches from 1.0363 to 1.0040. Form is still measured and shown (analytics), it just no longer moves the forecast.
 */
const FORM_WEIGHT = 0;
const HADV_WEIGHT = 0.5;
const DAY = 86_400_000;

/** Short-run form: how many recent games to compare against the long-run expectation. */
export const FORM_MATCHES = 6;
const FORM_MIN_MATCHES = 3;
/** Form is clamped so a hot streak can never dominate the long-run rating. */
const FORM_CLAMP = [0.82, 1.22] as const;
/** Home advantage is clamped per team for the same reason. */
const HADV_CLAMP = [0.77, 1.3] as const;
/**
 * Fixture congestion: a team with fewer rest days than this is tired. Congestion is only applied when the caller passes
 * the actual rest days (see `restDays`), so it never changes a plain model-only backtest.
 */
export const RESTED_DAYS = 6;
/** A rating rests on this many games before it is fully trusted (for the confidence badge and uncertainty). */
export const CONFIDENCE_GAMES = 12;

const clamp = (x: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, x));

/** Fit a league's ratings from matches played before `asOf`. Null with too little data. */
/**
 * Tunable parts of the fit (defaults = the constants above). formWeight / hadvWeight scale the short-run form and per-team home
 * advantage (1 = as fitted, 0 = off, in between = shrunk towards 1); rho is the low-score (Dixon-Coles) correction used in tests.
 */
export type FitOptions = { halfLifeDays?: number; priorGames?: number; newcomer?: { att: number; def: number }; formWeight?: number; hadvWeight?: number; rho?: number };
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
  // Per-team home advantage: how much better a team is at home than away, as a ratio of its expected goals, normalised so the
  // average team is 1 (the league's overall home edge is already in cH / cA, so this only adds each team's own difference).
  const hSum = new Map<string, number>(), hW = new Map<string, number>(), aSum = new Map<string, number>(), aW = new Map<string, number>();
  ms.forEach((m, i) => {
    const homeExp = cH * att.get(m.home)! * def.get(m.away)!, awayExp = cA * att.get(m.away)! * def.get(m.home)!;
    const wi = Math.min(w[i]!, 1);
    hSum.set(m.home, (hSum.get(m.home) ?? 0) + wi * (m.hg / homeExp));
    hW.set(m.home, (hW.get(m.home) ?? 0) + wi);
    aSum.set(m.home, (aSum.get(m.home) ?? 0) + wi * (m.ag / awayExp));
    aW.set(m.home, (aW.get(m.home) ?? 0) + wi);
    hSum.set(m.away, (hSum.get(m.away) ?? 0) + wi * (m.ag / awayExp));
    hW.set(m.away, (hW.get(m.away) ?? 0) + wi);
    aSum.set(m.away, (aSum.get(m.away) ?? 0) + wi * (m.hg / homeExp));
    aW.set(m.away, (aW.get(m.away) ?? 0) + wi);
  });
  // A team needs games both home and away before its own home advantage means anything; otherwise shrink to the league average.
  const MIN_SPLIT_GAMES = 6;
  const raw = new Map(names.map((t) => {
    const hg = hW.get(t) ?? 0, ag = aW.get(t) ?? 0;
    const ratio = hg >= MIN_SPLIT_GAMES && ag >= MIN_SPLIT_GAMES ? ((hSum.get(t) ?? 0) / hg) / Math.max(1e-6, (aSum.get(t) ?? 0) / ag) : 1;
    return [t, clamp(ratio, HADV_CLAMP)] as const;
  }));
  const haMean = names.reduce((s, t) => s + raw.get(t)!, 0) / names.length || 1;
  const hadv = new Map(names.map((t) => [t, clamp(raw.get(t)! / haMean, HADV_CLAMP)] as const));
  // Short-run form: actual goals for and against over the last FORM_MATCHES games versus what the long-run rating expected.
  const lastOf = new Map<string, PastMatch[]>();
  for (const m of ms) {
    for (const t of [m.home, m.away]) (lastOf.get(t) ?? lastOf.set(t, []).get(t)!).push(m);
  }
  const form = new Map<string, { att: number; def: number }>();
  for (const t of names) {
    const recent = (lastOf.get(t) ?? []).slice(-FORM_MATCHES);
    if (recent.length < FORM_MIN_MATCHES) { form.set(t, { att: 1, def: 1 }); continue; }
    let gf = 0, gExp = 0, ga = 0, gaExp = 0;
    for (const m of recent) {
      const home = m.home === t;
      gf += home ? m.hg : m.ag;
      ga += home ? m.ag : m.hg;
      const opp = home ? m.away : m.home;
      gExp += home ? cH * att.get(t)! * def.get(opp)! : cA * att.get(t)! * def.get(opp)!;
      gaExp += home ? cA * att.get(opp)! * def.get(t)! : cH * att.get(opp)! * def.get(t)!;
    }
    form.set(t, { att: clamp(gf / Math.max(1e-6, gExp), FORM_CLAMP), def: clamp(ga / Math.max(1e-6, gaExp), FORM_CLAMP) });
  }
  const last = new Map<string, number>();
  for (const m of ms) { last.set(m.home, Math.max(last.get(m.home) ?? 0, m.at)); last.set(m.away, Math.max(last.get(m.away) ?? 0, m.at)); }
  return {
    teams: new Map(names.map((t) => [t, { att: att.get(t)!, def: def.get(t)!, games: games.get(t)!, hadv: hadv.get(t)!, form: form.get(t)!, last: last.get(t) ?? asOf }])),
    cH, cA, ha: haMean, fittedAt: asOf, matches: ms.length, formWeight: opt.formWeight ?? FORM_WEIGHT, hadvWeight: opt.hadvWeight ?? HADV_WEIGHT,
  };
}

/**
 * Expected goals for a match between two rated teams (unknown team: null).
 *
 * On top of the long-run attack / defence ratings this applies, in order:
 *  - each team's own home advantage (`hadv`, normalised so the average team is 1);
 *  - short-run form (clamped, so a streak cannot outweigh the long run);
 *  - fixture congestion: a team on fewer rest days than `RESTED_DAYS` loses a little sharpness. Rest days come from the caller
 *    (the model only knows when a team last played), so a plain model-only backtest is unchanged unless it passes them.
 */
export function expectedGoals(
  model: LeagueModel,
  home: string,
  away: string,
  rest?: { home: number | null; away: number | null } | null,
): { lh: number; la: number } | null {
  const h = model.teams.get(home), a = model.teams.get(away);
  if (!h || !a) return null;
  const tired = (d: number | null | undefined) => (d == null ? 1 : d >= RESTED_DAYS ? 1 : d <= 2 ? 0.94 : d <= 4 ? 0.97 : 0.99);
  const fw = model.formWeight ?? FORM_WEIGHT, hw = model.hadvWeight ?? HADV_WEIGHT;
  const homeForm = Math.pow((h.form?.att ?? 1) * (a.form?.def ?? 1), fw);
  const awayForm = Math.pow((a.form?.att ?? 1) * (h.form?.def ?? 1), fw);
  const lh = model.cH * h.att * a.def * Math.pow(h.hadv ?? 1, hw) * homeForm * tired(rest?.home);
  const la = model.cA * a.att * h.def * Math.pow(a.hadv ?? 1, hw) * awayForm * tired(rest?.away);
  return { lh: Math.max(0.05, lh), la: Math.max(0.05, la) };
}

/**
 * How much we trust a team's rating (0–1): it rises with the number of games it rests on. Used for the confidence badge, so a
 * promoted side with a handful of games is never shown as a firm call.
 */
export function teamConfidence(model: LeagueModel, home: string, away: string): number {
  const h = model.teams.get(home), a = model.teams.get(away);
  if (!h || !a) return 0;
  const few = Math.min(h.games, a.games);
  return Math.min(1, few / CONFIDENCE_GAMES);
}

/** Rest days for each side before a kick-off, from the model's last-played dates (null when unknown). */
export function restDays(model: LeagueModel, home: string, away: string, kickoff: number): { home: number | null; away: number | null } {
  const h = model.teams.get(home), a = model.teams.get(away);
  const days = (last: number | undefined) => (last == null || !Number.isFinite(last) ? null : Math.max(0, Math.round((kickoff - last) / DAY)));
  return { home: days(h?.last), away: days(a?.last) };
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
    const c = marketChances(g, opt.rho ?? RHO), s = score1x2(c, result), b = score1x2(base, result);
    sums.n++; sums.ll += s.logLoss; sums.br += s.brier; sums.hit += Number(s.hit); sums.baseLl += b.logLoss; sums.baseBr += b.brier; sums.baseHit += Number(b.hit);
    sums.overLl += -Math.log(Math.max(1e-6, m.hg + m.ag > 2 ? c.over25 : 1 - c.over25));
  }
  const n = sums.n || 1;
  return {
    matches: sums.n, logLoss: sums.ll / n, brier: sums.br / n, hitRate: sums.hit / n,
    baseLogLoss: sums.baseLl / n, baseBrier: sums.baseBr / n, baseHitRate: sums.baseHit / n, over25LogLoss: sums.overLl / n,
  };
}

// ---------- wider markets ----------

/**
 * Chances of the fuller set of football markets from expected goals: the result and double chance, both-teams-to-score, and the
 * goals lines we price (1.5 / 2.5 / 3.5), plus each side's team total over 0.5 / 1.5, and the likeliest correct scores.
 *
 * Everything comes from the same Dixon-Coles score grid as `marketChances`, so these are internally consistent with the result
 * chances rather than a separate guess. Draw-no-bet and double-chance chances are renormalised over the outcomes that can still win.
 */
export function fullMarkets(g: { lh: number; la: number }, rho = RHO) {
  const grid: number[][] = [];
  let total = 0;
  for (let i = 0; i <= 10; i++) {
    grid.push([]);
    for (let j = 0; j <= 10; j++) {
      let p = pois(i, g.lh) * pois(j, g.la);
      if (i === 0 && j === 0) p *= 1 - g.lh * g.la * rho;
      else if (i === 0 && j === 1) p *= 1 + g.lh * rho;
      else if (i === 1 && j === 0) p *= 1 + g.la * rho;
      else if (i === 1 && j === 1) p *= 1 - rho;
      grid[i]!.push(p);
      total += p;
    }
  }
  const at = (i: number, j: number) => grid[i]![j]! / total;
  let home = 0, draw = 0, away = 0, bttsYes = 0;
  let over15 = 0, over25 = 0, over35 = 0;
  let homeOver05 = 0, homeOver15 = 0, awayOver05 = 0, awayOver15 = 0;
  let cleanSheetHome = 0, cleanSheetAway = 0, wtnHome = 0, wtnAway = 0;
  const scores: [string, number][] = [];
  for (let i = 0; i <= 10; i++)
    for (let j = 0; j <= 10; j++) {
      const p = at(i, j);
      if (i > j) home += p;
      else if (i === j) draw += p;
      else away += p;
      if (i > 0 && j > 0) bttsYes += p;
      if (i + j > 1.5) over15 += p;
      if (i + j > 2.5) over25 += p;
      if (i + j > 3.5) over35 += p;
      if (i > 0.5) homeOver05 += p;
      if (i > 1.5) homeOver15 += p;
      if (j > 0.5) awayOver05 += p;
      if (j > 1.5) awayOver15 += p;
      if (j === 0) cleanSheetHome += p;
      if (i === 0) cleanSheetAway += p;
      if (i > j && j === 0) wtnHome += p;
      if (j > i && i === 0) wtnAway += p;
      scores.push([`${i}-${j}`, p]);
    }
  // Double chance is simply the sum of its two outcomes: they are mutually exclusive, and the third outcome is just excluded, so no
  // renormalising is needed (and the three of them legitimately sum to 2, each outcome appearing twice). Draw no bet DOES return the
  // stake on a draw, so its chances are renormalised over the two outcomes that can still win.
  const dc = { "1x": home + draw, "12": home + away, "x2": draw + away };
  const dnbS = home + away;
  const dnb = dnbS > 0 ? { home: home / dnbS, away: away / dnbS } : { home: 0.5, away: 0.5 };
  return {
    result: { home, draw, away },
    doubleChance: dc,
    drawNoBet: dnb,
    btts: { yes: bttsYes, no: 1 - bttsYes },
    totals: { over15, under15: 1 - over15, over25, under25: 1 - over25, over35, under35: 1 - over35 },
    teamTotals: { homeOver05, homeOver15, awayOver05, awayOver15 },
    cleanSheet: { home: cleanSheetHome, away: cleanSheetAway },
    winToNil: { home: wtnHome, away: wtnAway },
    correctScore: scores.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([score, p]) => ({ score, chance: p })),
  };
}

// ---------- calibration ----------

export type CalibrationBin = { from: number; to: number; picks: number; expected: number; actual: number };
export type Calibration = { bins: CalibrationBin[]; maxGap: number; samples: number; brier: number };

/**
 * Reliability of the published chances: put the forecasts in probability buckets and compare the average forecast with how often
 * the outcome really happened. A well-calibrated model sits near the diagonal; `maxGap` is the worst bucket, which is what we show
 * so an over-confident model cannot hide inside a good average. `samples` must be read before trusting the rest.
 */
export function calibrate(pairs: { p: number; won: boolean }[], bins = 5): Calibration {
  const filled: { p: number; won: boolean }[] = pairs.filter((x) => Number.isFinite(x.p) && x.p > 0 && x.p < 1);
  const brier = filled.length ? filled.reduce((s, x) => s + (x.p - Number(x.won)) ** 2, 0) / filled.length : 0;
  const out: CalibrationBin[] = [];
  for (let b = 0; b < bins; b++) {
    const lo = b / bins, hi = (b + 1) / bins;
    const inBin = filled.filter((x) => (b === bins - 1 ? x.p >= lo && x.p <= hi : x.p >= lo && x.p < hi));
    const expected = inBin.reduce((s, x) => s + x.p, 0);
    const actual = inBin.reduce((s, x) => s + Number(x.won), 0);
    out.push({ from: lo, to: hi, picks: inBin.length, expected: inBin.length ? expected / inBin.length : 0, actual: inBin.length ? actual / inBin.length : 0 });
  }
  const withPicks = out.filter((x) => x.picks > 0);
  return { bins: out, maxGap: withPicks.length ? Math.max(...withPicks.map((x) => Math.abs(x.expected - x.actual))) : 0, samples: filled.length, brier };
}
