/**
 * Bet Builder pricing: several picks from ONE football match in one bet. The picks are not independent ("home win" and "over
 * 2.5 goals" tend to happen together), so multiplying their odds would be wrong and exploitable. Instead:
 *  1. fit a scoring model (independent Poisson goals for each team) to the match's own prices: the match result, and the
 *     2.5 goals line when there is one, with the bookmaker margin taken out;
 *  2. add up the model's chance of every final score at which ALL the picks win;
 *  3. price that chance with the Bet Builder margin, never above what the picks would pay as separate odds multiplied.
 * Only full-time football markets that the final score settles cleanly: result, double chance, totals, both teams to score,
 * handicap and correct score.
 */
import { isEventMarket, parseMarket, resolveOutcome } from "./betting.ts";

export const BUILDER_MARGIN = 0.1;
export const BUILDER_MAX_PICKS = 6;
export const BUILDER_FAMILIES = ["1x2", "dc", "ou", "btts", "hts", "ats", "oe", "hc", "cs", "gs", "bk", "cd"];

/**
 * Player and card markets of one match (src/server/playerstats.ts): for each goalscorer, which side he plays for and his share of
 * that side's goals (q, so P(scores | the side scores n) = 1 - (1 - q)^n, given he plays); each booking candidate's chance of a
 * card; and the expected total of cards (Poisson). Cards are taken as independent of the score.
 */
export type EventModel = { gs: Record<string, { side: "h" | "a"; q: number }>; bk: Record<string, number>; cards: number };
const poisCdf = (l: number, k: number) => {
  let p = 0;
  for (let i = 0; i <= k; i++) p += pois(l, i);
  return p;
};
/** The chance of one event pick given the final score (home i, away j), or null when the model doesn't cover it. */
function eventChance(market: string, outcome: string, i: number, j: number, ev: EventModel): number | null {
  if (market === "gs") {
    const g = ev.gs[outcome];
    return g ? 1 - Math.pow(1 - g.q, g.side === "h" ? i : j) : null;
  }
  if (market === "bk") return ev.bk[outcome] ?? null;
  const cd = /^cd(\d+)$/.exec(market);
  if (cd) {
    const under = poisCdf(ev.cards, Math.floor(Number(cd[1]) / 10));
    return outcome === "under" ? under : outcome === "over" ? 1 - under : null;
  }
  return null;
}
const MAX_GOALS = 10;

const pois = (l: number, k: number) => {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
};
function grid(lh: number, la: number): number[][] {
  const g: number[][] = [];
  for (let i = 0; i <= MAX_GOALS; i++) {
    g.push([]);
    for (let j = 0; j <= MAX_GOALS; j++) g[i]!.push(pois(lh, i) * pois(la, j));
  }
  return g;
}

/** Fair chances from decimal odds (any number of outcomes) by Shin's method; falls back to plain normalising. */
export function shinChances(odds: number[]): number[] {
  const q = odds.map((x) => 1 / x);
  const B = q.reduce((a, b) => a + b, 0);
  const at = (z: number) => q.map((x) => (Math.sqrt(z * z + (4 * (1 - z) * x * x) / B) - z) / (2 * (1 - z)));
  let z = 0;
  for (let i = 0; i < 60 && B > 1; i++) z = Math.max(0, Math.min(0.5, z + (at(z).reduce((a, b) => a + b, 0) - 1) * 0.5));
  const p = at(z);
  const s = p.reduce((a, b) => a + b, 0);
  return Number.isFinite(s) && s > 0 ? p.map((x) => x / s) : q.map((x) => x / B);
}

/**
 * Expected goals (home, away) that best match the prices. `result` = odds x100 for home/draw/away; `ou25` = over/under 2.5
 * odds x100 if offered. Margins are removed with Shin's method, which puts more of the bookmaker's margin on the outsiders (where
 * bookmakers really put it); tested on 3,386 matches it is more accurate than spreading the margin evenly.
 */
export function fitGoals(result: { home: number; draw: number; away: number }, ou25?: { over: number; under: number } | null): { lh: number; la: number } {
  const norm = shinChances;
  const [ph, pd, pa] = norm([result.home, result.draw, result.away]) as [number, number, number];
  const po = ou25 ? norm([ou25.over, ou25.under])[0]! : null;
  const err = (lh: number, la: number) => {
    const g = grid(lh, la);
    let h = 0, d = 0, a = 0, over = 0;
    for (let i = 0; i <= MAX_GOALS; i++)
      for (let j = 0; j <= MAX_GOALS; j++) {
        const p = g[i]![j]!;
        if (i > j) h += p;
        else if (i === j) d += p;
        else a += p;
        if (i + j > 2.5) over += p;
      }
    return (h - ph) ** 2 + (d - pd) ** 2 + (a - pa) ** 2 + (po === null ? 0 : (over - po) ** 2);
  };
  // Coarse search, then a finer one around the best point.
  let best = { lh: 1.3, la: 1.1, e: Infinity };
  for (let lh = 0.15; lh <= 4.01; lh += 0.1)
    for (let la = 0.15; la <= 4.01; la += 0.1) {
      const e = err(lh, la);
      if (e < best.e) best = { lh, la, e };
    }
  const c = best;
  for (let lh = c.lh - 0.1; lh <= c.lh + 0.1; lh += 0.01)
    for (let la = c.la - 0.1; la <= c.la + 0.1; la += 0.01) {
      if (lh <= 0.05 || la <= 0.05) continue;
      const e = err(lh, la);
      if (e < best.e) best = { lh, la, e };
    }
  return { lh: best.lh, la: best.la };
}

/** The model's chance that every pick wins. */
export function jointChance(picks: { market: string; outcome: string }[], goals: { lh: number; la: number }, ev?: EventModel | null): number {
  const g = grid(goals.lh, goals.la);
  const scorePicks = picks.filter((k) => !isEventMarket(k.market));
  const eventPicks = picks.filter((k) => isEventMarket(k.market));
  let p = 0;
  for (let i = 0; i <= MAX_GOALS; i++)
    for (let j = 0; j <= MAX_GOALS; j++) {
      if (!scorePicks.every((k) => resolveOutcome(k.market, k.outcome, i, j) === "won")) continue;
      let cell = g[i]![j]!;
      for (const k of eventPicks) cell *= ev ? (eventChance(k.market, k.outcome, i, j, ev) ?? 0) : 0;
      p += cell;
    }
  return p;
}

/**
 * Price a Bet Builder (odds x100), or an error. `prices` = every open price of the match, "market:outcome" → odds x100.
 * `picks` = the chosen selections with their own odds.
 */
export function builderPrice(prices: Record<string, number>, picks: { market: string; outcome: string; odds: number }[], ev?: EventModel | null): { odds: number; chance: number } | { error: string } {
  if (picks.length < 2) return { error: "Pick at least two selections from this match." };
  if (picks.length > BUILDER_MAX_PICKS) return { error: `A Bet Builder can have up to ${BUILDER_MAX_PICKS} picks.` };
  if (new Set(picks.map((p) => p.market)).size !== picks.length) return { error: "Only one pick per market." };
  if (picks.some((p) => !BUILDER_FAMILIES.includes(parseMarket(p.market)?.family ?? ""))) return { error: "Bet Builder takes full-time result, double chance, goals, both teams to score, team to score, odd/even, handicap and correct score picks." };
  const home = prices["1x2:home"], draw = prices["1x2:draw"], away = prices["1x2:away"];
  if (!home || !draw || !away) return { error: "Bet Builder needs the match result market." };
  const ou = prices["ou25:over"] && prices["ou25:under"] ? { over: prices["ou25:over"]!, under: prices["ou25:under"]! } : null;
  const goals = fitGoals({ home, draw, away }, ou);
  if (picks.some((k) => isEventMarket(k.market)) && !ev) return { error: "Player and card picks can't be built right now. Try again in a minute." };
  const p = jointChance(picks, goals, ev);
  if (p < 0.002) return { error: "These picks can't all win together (or almost never do). Change one of them." };
  const fair = Math.floor(100 / (p * (1 + BUILDER_MARGIN)));
  // Never pay more than the same picks as separate odds multiplied.
  const product = picks.reduce((acc, k) => acc * (k.odds / 100), 1) * 100;
  const odds = Math.max(101, Math.min(fair, Math.floor(product), 100_000));
  return { odds, chance: p };
}

/** Share of a match's expected goals scored in the first half (about 45% in the big leagues). */
const FIRST_HALF_SHARE = 0.45;
/** Share of the expected goals scored by the end of minute 10 / 15 / 20 (early minutes are quieter than the average minute). */
const MINUTE_SHARE: Record<number, number> = { 10: 0.09, 15: 0.14, 20: 0.19 };

/**
 * Chance of a first-half or minute pick from the match's expected goals: the first half is its own score grid (45% of the goals),
 * the second half another (55%), independent; a minute market is the grid of the goals up to that minute.
 */
export function halfChance(market: string, outcome: string, goals: { lh: number; la: number }): number {
  const m = parseMarket(market);
  if (!m) return 0;
  if (m.family === "mw") {
    const w = MINUTE_SHARE[m.line!] ?? m.line! / 90;
    const g = grid(goals.lh * w, goals.la * w);
    let p = 0;
    for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) if ((i > j ? "home" : i < j ? "away" : "draw") === outcome) p += g[i]![j]!;
    return p;
  }
  const g1 = grid(goals.lh * FIRST_HALF_SHARE, goals.la * FIRST_HALF_SHARE);
  let p = 0;
  if (m.family !== "htft") {
    for (let i = 0; i <= MAX_GOALS; i++) for (let j = 0; j <= MAX_GOALS; j++) if (resolveOutcome(market, outcome, i, j, { home: i, away: j }) === "won") p += g1[i]![j]!;
    return p;
  }
  const g2 = grid(goals.lh * (1 - FIRST_HALF_SHARE), goals.la * (1 - FIRST_HALF_SHARE));
  for (let i = 0; i <= 6; i++)
    for (let j = 0; j <= 6; j++)
      for (let k = 0; k <= 6; k++)
        for (let l = 0; l <= 6; l++) if (resolveOutcome(market, outcome, i + k, j + l, { home: i, away: j }) === "won") p += g1[i]![j]! * g2[k]![l]!;
  return p;
}

/** First-half and minute markets added to every football match (priced by halfChance). */
export const HALF_MARKETS = ["ht1x2", "h1ou5", "h1ou15", "h1ou25", "htft", "h1cs", "m10", "m15", "m20"];

/** Markets we add to every football match from its own result (and 2.5 goals) prices, when the match doesn't have them yet. */
export const DERIVED_MARKETS = ["dc", "ou5", "ou15", "ou25", "ou35", "ou45", "btts", "hts", "ats", "oe", "hc-10", "hc+10", "hc-15", "cs", ...HALF_MARKETS];
/** Margin on the derived prices; correct score carries a bigger one, as at every bookmaker. */
const DERIVED_MARGIN = 0.07, CS_MARGIN = 0.2;

/**
 * The extra markets for a football match, priced from the same score model as the Bet Builder (fitted to the match's own
 * prices), "market:outcome" → odds x100. Markets the match already has are left alone; an outcome too unlikely to price
 * sensibly drops its whole market (correct score: just that score).
 */
export function deriveFootballPrices(prices: Record<string, number>, outcomes: (market: string) => string[]): Record<string, number> {
  const home = prices["1x2:home"], draw = prices["1x2:draw"], away = prices["1x2:away"];
  if (!home || !draw || !away) return {};
  const ou = prices["ou25:over"] && prices["ou25:under"] ? { over: prices["ou25:over"]!, under: prices["ou25:under"]! } : null;
  const goals = fitGoals({ home, draw, away }, ou);
  const have = new Set(Object.keys(prices).map((k) => k.split(":")[0]));
  const out: Record<string, number> = {};
  for (const market of DERIVED_MARKETS) {
    if (have.has(market)) continue;
    // Correct-score style markets (many outcomes) carry the bigger margin; HT/FT is one of them.
    const cs = market === "cs" || market === "h1cs" || market === "htft";
    const half = HALF_MARKETS.includes(market);
    const m = 1 + (cs ? CS_MARGIN : DERIVED_MARGIN);
    const priced: [string, number][] = [];
    let skip = false;
    for (const o of outcomes(market)) {
      const p = half ? halfChance(market, o, goals) : jointChance([{ market, outcome: o }], goals);
      if (p < (cs ? 0.01 : 0.02) || p > 0.96) {
        if (cs) continue;
        skip = true;
        break;
      }
      priced.push([o, Math.max(101, Math.min(cs ? 25_000 : 5_000, Math.floor(100 / (p * m))))]);
    }
    if (skip || !priced.length) continue;
    for (const [o, v] of priced) out[`${market}:${o}`] = v;
  }
  return out;
}
