/**
 * Ayo Showdown: four simulated games of Ayo (Ayo Olopon, the Yoruba Mancala) between made-up masters, on the Virtual Football
 * clock (bets close at the round's start, games play over 45 seconds). Each game captures all 48 seeds: whoever ends with more
 * wins (24–24 is a draw). Home's seed count is drawn like 48 coin flips weighted by the two ratings, which gives exact chances
 * for every market. Prices carry the same 8% margin as the other virtual sports.
 */
import { rng } from "./virtual.ts";

const MARGIN = 0.08;
export const AY_SEEDS = 48;
export const AY_PER_ROUND = 4;
export const AY_PLAYERS: { name: string; rating: number }[] = [
  { name: "Baba Ayo of Oyo", rating: 1.3 }, { name: "Iya Ibeji", rating: 1.2 }, { name: "Oba Olopon", rating: 1.15 }, { name: "Ade Seeds", rating: 1.05 },
  { name: "Mama Ijebu", rating: 1.0 }, { name: "Tunde the Counter", rating: 0.95 }, { name: "Alhaji Board", rating: 0.9 }, { name: "Bisi Quick-hand", rating: 0.85 },
  { name: "Egba Master", rating: 0.8 }, { name: "Kemi Ogbomoso", rating: 0.75 },
];

export type AOutcome = "home" | "away" | "draw" | "h2" | "h8" | "a2" | "a8";
export const A_OUTCOMES: AOutcome[] = ["home", "away", "draw", "h2", "h8", "a2", "a8"];
export type AMatch = { id: string; home: string; away: string; q: number };
/** Seeds captured by each player (they always add up to 48). */
export type AResult = { home: number; away: number };

export function ayMatchesFor(r: number): AMatch[] {
  const rand = rng(Math.imul((r | 0) + 7919, 0x45d9f3b));
  const order = AY_PLAYERS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return Array.from({ length: AY_PER_ROUND }, (_, m) => {
    const h = AY_PLAYERS[order[m * 2]!]!, a = AY_PLAYERS[order[m * 2 + 1]!]!;
    // Chance that any one seed ends with home: close to a half, leaning to the stronger player.
    return { id: `a${r}-${m}`, home: h.name, away: a.name, q: 1 / (1 + Math.exp(-0.4 * (h.rating - a.rating))) };
  });
}

/** P(home ends with exactly k seeds), for k = 0..48. */
function seedChances(q: number): number[] {
  const out: number[] = [];
  let c = 1; // C(48, k)
  for (let k = 0; k <= AY_SEEDS; k++) {
    if (k > 0) c = (c * (AY_SEEDS - k + 1)) / k;
    out.push(c * q ** k * (1 - q) ** (AY_SEEDS - k));
  }
  return out;
}

export function ayChances(q: number): Record<AOutcome, number> {
  const p = seedChances(q);
  const sum = (from: number, to: number) => p.slice(from, to + 1).reduce((s, x) => s + x, 0);
  return { home: sum(25, 48), away: sum(0, 23), draw: p[24]!, h2: sum(25, 27), h8: sum(28, 48), a2: sum(21, 23), a8: sum(0, 20) };
}

export function ayOdds(m: Pick<AMatch, "q">): Record<AOutcome, number> {
  const c = ayChances(m.q);
  const price = (x: number) => Math.max(105, Math.min(100_000, Math.floor(100 / (x * (1 + MARGIN)))));
  return Object.fromEntries(A_OUTCOMES.map((k) => [k, price(c[k])])) as Record<AOutcome, number>;
}

export function aySimulate(m: Pick<AMatch, "q">, rand: () => number): AResult {
  let home = 0;
  for (let i = 0; i < AY_SEEDS; i++) if (rand() < m.q) home++;
  return { home, away: AY_SEEDS - home };
}

export function ayWon(o: AOutcome, r: AResult): boolean {
  const margin = r.home - r.away;
  if (o === "home") return margin > 0;
  if (o === "away") return margin < 0;
  if (o === "draw") return margin === 0;
  if (o === "h2") return margin >= 2 && margin <= 6;
  if (o === "h8") return margin >= 8;
  if (o === "a2") return margin <= -2 && margin >= -6;
  return margin <= -8;
}
export const ayLabel = (o: AOutcome, m: Pick<AMatch, "home" | "away">) =>
  o === "draw" ? `Draw 24–24 (${m.home} v ${m.away})` : o === "home" ? `${m.home} to win` : o === "away" ? `${m.away} to win`
  : `${o[0] === "h" ? m.home : m.away} wins by ${o.endsWith("8") ? "8 or more seeds" : "2 to 6 seeds"}`;
export const ayResultText = (r: AResult, m: Pick<AMatch, "home" | "away">) =>
  r.home === r.away ? "Draw, 24 seeds each" : `${r.home > r.away ? m.home : m.away} wins ${Math.max(r.home, r.away)}–${Math.min(r.home, r.away)}`;
