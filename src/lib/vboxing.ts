/**
 * Virtual Boxing: four simulated 6-round bouts between made-up fighters on the Virtual Football clock (bets close at the round's
 * start, bouts play over 45 seconds). Markets: winner (or a draw), and how the winner wins (knockout or points). Prices carry the
 * same 8% margin as the other virtual sports.
 */
import { rng } from "./virtual.ts";

const MARGIN = 0.08;
const DRAW = 0.04;
const KO = 0.45;
export const BX_ROUNDS = 6;
export const BX_PER_ROUND = 4;
export const BX_FIGHTERS: { name: string; rating: number }[] = [
  { name: "Iron Bayo", rating: 1.3 }, { name: "Thunder Emeka", rating: 1.2 }, { name: "Lion Musa", rating: 1.15 }, { name: "Kid Dynamite Obi", rating: 1.05 },
  { name: "Hammer Tunde", rating: 1.0 }, { name: "Cobra Ike", rating: 0.95 }, { name: "Rock Sani", rating: 0.9 }, { name: "Storm Kunle", rating: 0.85 },
  { name: "Bullet Chuka", rating: 0.8 }, { name: "Tiger Femi", rating: 0.75 },
];

export type BOutcome = "home" | "away" | "draw" | "hko" | "hpts" | "ako" | "apts";
export const B_OUTCOMES: BOutcome[] = ["home", "away", "draw", "hko", "hpts", "ako", "apts"];
export type BMatch = { id: string; home: string; away: string; p: number };
/** winner, how, and the round it ended (6 for points and draws); cards are the three judges' totals for home–away. */
export type BResult = { winner: "home" | "away" | "draw"; method: "KO" | "PTS"; round: number; cards: [number, number][] };

/** The four bouts of round r, with home's chance of winning if it isn't a draw. */
export function bxMatchesFor(r: number): BMatch[] {
  const rand = rng(Math.imul((r | 0) + 4099, 0x2c1b3c6d));
  const order = BX_FIGHTERS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return Array.from({ length: BX_PER_ROUND }, (_, m) => {
    const h = BX_FIGHTERS[order[m * 2]!]!, a = BX_FIGHTERS[order[m * 2 + 1]!]!;
    return { id: `b${r}-${m}`, home: h.name, away: a.name, p: 1 / (1 + Math.exp(-3 * (h.rating - a.rating))) };
  });
}

export function bxChances(p: number): Record<BOutcome, number> {
  const h = (1 - DRAW) * p, a = (1 - DRAW) * (1 - p);
  return { home: h, away: a, draw: DRAW, hko: h * KO, hpts: h * (1 - KO), ako: a * KO, apts: a * (1 - KO) };
}

export function bxOdds(m: Pick<BMatch, "p">): Record<BOutcome, number> {
  const c = bxChances(m.p);
  const price = (x: number) => Math.max(105, Math.floor(100 / (x * (1 + MARGIN))));
  return Object.fromEntries(B_OUTCOMES.map((k) => [k, price(c[k])])) as Record<BOutcome, number>;
}

/** Fight a bout: the result from the chances, then a believable ending round and judges' cards. */
export function bxSimulate(m: Pick<BMatch, "p">, rand: () => number): BResult {
  const x = rand();
  const c = bxChances(m.p);
  if (x < c.draw) {
    const s = 55 + Math.floor(rand() * 3);
    return { winner: "draw", method: "PTS", round: BX_ROUNDS, cards: [[s, s], [s + 1, s - 1], [s - 1, s + 1]] };
  }
  const winner = x < c.draw + c.home ? "home" : "away";
  const ko = rand() < KO;
  const round = ko ? 1 + Math.floor(rand() * BX_ROUNDS) : BX_ROUNDS;
  const cards = Array.from({ length: 3 }, () => {
    const lose = 54 + Math.floor(rand() * 4); // 54–57 against the winner's 58–60
    const win = Math.max(lose + 1, 58 + Math.floor(rand() * 3));
    return (winner === "home" ? [win, lose] : [lose, win]) as [number, number];
  });
  return { winner, method: ko ? "KO" : "PTS", round, cards };
}

export const bxWon = (o: BOutcome, r: Pick<BResult, "winner" | "method">) =>
  o === "home" || o === "away" || o === "draw" ? r.winner === o : o === `${r.winner[0]}${r.method.toLowerCase()}` && r.winner !== "draw";
export const bxLabel = (o: BOutcome, m: Pick<BMatch, "home" | "away">) =>
  o === "draw" ? `Draw (${m.home} v ${m.away})` : `${o[0] === "h" ? m.home : m.away} ${o === "home" || o === "away" ? "to win" : o.endsWith("ko") ? "by knockout" : "on points"}`;
export const bxResultText = (r: BResult, m: Pick<BMatch, "home" | "away">) =>
  r.winner === "draw" ? "Draw on points" : `${r.winner === "home" ? m.home : m.away} wins ${r.method === "KO" ? `by KO in round ${r.round}` : "on points"}`;
