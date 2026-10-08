/**
 * Virtual Tennis: four simulated best-of-three matches between made-up players on the Virtual Football clock (bets close at the
 * round's start, matches play over 45 seconds). Markets: match winner, and the exact set score. Each player wins a set with a
 * chance from the two ratings; prices carry the same 8% margin as the other virtual sports.
 */
import { rng } from "./virtual.ts";

const MARGIN = 0.08;
export const TN_PER_ROUND = 4;
export const TN_PLAYERS: { name: string; rating: number }[] = [
  { name: "Ada Okafor", rating: 1.25 }, { name: "Tunde Bello", rating: 1.15 }, { name: "Zainab Musa", rating: 1.1 }, { name: "Chidi Eze", rating: 1.0 },
  { name: "Amara Nwosu", rating: 0.95 }, { name: "Femi Adeyemi", rating: 0.9 }, { name: "Halima Sani", rating: 0.85 }, { name: "Kelechi Obi", rating: 0.8 },
];

export type TOutcome = "home" | "away" | "s20" | "s21" | "s12" | "s02";
export const T_OUTCOMES: TOutcome[] = ["home", "away", "s20", "s21", "s12", "s02"];
export type TMatch = { id: string; home: string; away: string; p: number };
export type TResult = { sets: [number, number][]; home: number; away: number };

/** The four matches of round r, with home's chance of winning a set. */
export function tnMatchesFor(r: number): TMatch[] {
  const rand = rng(Math.imul((r | 0) + 1777, 0x165667b1));
  const order = TN_PLAYERS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return Array.from({ length: TN_PER_ROUND }, (_, m) => {
    const h = TN_PLAYERS[order[m * 2]!]!, a = TN_PLAYERS[order[m * 2 + 1]!]!;
    return { id: `t${r}-${m}`, home: h.name, away: a.name, p: 1 / (1 + Math.exp(-2.2 * (h.rating - a.rating))) };
  });
}

export function tnChances(p: number): Record<TOutcome, number> {
  const q = 1 - p;
  const s20 = p * p, s21 = 2 * p * p * q, s12 = 2 * p * q * q, s02 = q * q;
  return { home: s20 + s21, away: s12 + s02, s20, s21, s12, s02 };
}

export function tnOdds(m: Pick<TMatch, "p">): Record<TOutcome, number> {
  const c = tnChances(m.p);
  const price = (x: number) => Math.max(105, Math.floor(100 / (x * (1 + MARGIN))));
  return Object.fromEntries(T_OUTCOMES.map((k) => [k, price(c[k])])) as Record<TOutcome, number>;
}

/** Play a match: set winners from the chance, then believable game scores. */
export function tnSimulate(m: Pick<TMatch, "p">, rand: () => number): TResult {
  const sets: [number, number][] = [];
  let h = 0, a = 0;
  while (h < 2 && a < 2) {
    const homeWins = rand() < m.p;
    const x = rand();
    const loser = x < 0.12 ? 6 : x < 0.25 ? 5 : Math.floor(rand() * 5); // 7-6, 7-5, or 6-0 … 6-4
    const w = loser >= 5 ? 7 : 6;
    sets.push(homeWins ? [w, loser] : [loser, w]);
    if (homeWins) h++;
    else a++;
  }
  return { sets, home: h, away: a };
}

export const tnWon = (o: TOutcome, r: Pick<TResult, "home" | "away">) =>
  o === "home" ? r.home > r.away : o === "away" ? r.away > r.home : o === `s${r.home}${r.away}`;
export const tnLabel = (o: TOutcome, m: Pick<TMatch, "home" | "away">) =>
  o === "home" ? `${m.home} to win` : o === "away" ? `${m.away} to win` : `Sets ${o[1]}–${o[2]} (${m.home} first)`;
