/**
 * Our own football odds: the team-strength model's expected goals → the chance of every outcome (Dixon–Coles score grid) →
 * a price with our margin on top. No bookmaker feed needed, so it costs no odds credits.
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { fullMarkets } from "./ratings.ts";

/** Longest price we offer on our own odds: the model is least sure about big outsiders, so they are capped. */
export const OWN_MAX_ODDS = 1500;
/** A market where the model gives one side more than this goes out (1.01-style prices are not worth the risk). */
const MAX_CHANCE = 0.94;

/** "market:outcome" → odds x100 for match result, double chance, draw no bet, totals 1.5/2.5/3.5 and both teams to score. */
export function ownFootballPrices(g: { lh: number; la: number }, marginPct: number): Record<string, number> {
  const fm = fullMarkets(g);
  const m = 1 + Math.max(0, marginPct) / 100;
  const price = (p: number) => Math.min(OWN_MAX_ODDS, Math.floor(100 / (p * m)));
  const out: Record<string, number> = {};
  const add = (market: string, chances: Record<string, number>) => {
    const ps = Object.values(chances);
    if (ps.some((p) => !(p > 0) || p > MAX_CHANCE)) return;
    const prices = Object.entries(chances).map(([k, p]) => [k, price(p)] as const);
    if (prices.some(([, v]) => v < 101)) return;
    for (const [k, v] of prices) out[`${market}:${k}`] = v;
  };
  add("1x2", { home: fm.result.home, draw: fm.result.draw, away: fm.result.away });
  add("dc", { "1x": fm.doubleChance["1x"], "12": fm.doubleChance["12"], x2: fm.doubleChance.x2 });
  add("dnb", { home: fm.drawNoBet.home, away: fm.drawNoBet.away });
  add("ou15", { over: fm.totals.over15, under: fm.totals.under15 });
  add("ou25", { over: fm.totals.over25, under: fm.totals.under25 });
  add("ou35", { over: fm.totals.over35, under: fm.totals.under35 });
  add("btts", { yes: fm.btts.yes, no: fm.btts.no });
  return out;
}
