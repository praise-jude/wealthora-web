/**
 * Virtual Basketball: computer-simulated games between made-up teams, on the same 3-minute rounds as Virtual Football
 * (bets close at the round's tip-off; the games play over 45 seconds). Markets: home win, away win (overtime decides a tie),
 * and total points over/under the line. Results come from the server's secret (see server/vbasket.ts).
 */
import { rng } from "./virtual.ts";

const MARGIN = 0.08;
export const BB_PER_ROUND = 6;
/** Spread of each team's points around its expectation. */
const SD = 11;

export const BB_TEAMS: { name: string; off: number; def: number }[] = [
  { name: "Lagos Tigers", off: 0.08, def: 0.05 }, { name: "Abuja Hoopers", off: 0.06, def: 0.06 }, { name: "Kano Blaze", off: 0.04, def: 0.02 },
  { name: "Delta Dunkers", off: 0.05, def: -0.01 }, { name: "Enugu Giants", off: 0.02, def: 0.04 }, { name: "Port Harcourt Kings", off: 0.03, def: 0.0 },
  { name: "Ibadan Rockets", off: 0.0, def: 0.02 }, { name: "Benin Warriors", off: -0.01, def: 0.0 }, { name: "Jos Thunder", off: -0.02, def: 0.01 },
  { name: "Calabar Jets", off: -0.03, def: -0.02 }, { name: "Owerri Panthers", off: -0.04, def: -0.03 }, { name: "Ilorin Hawks", off: -0.06, def: -0.02 },
];

export type BMatch = { id: string; home: string; away: string; mh: number; ma: number; line: number };
export type BOdds = Record<"home" | "away" | "over" | "under", number>;
export type BResult = { home: number; away: number; quarters: [number, number][]; ot: number };

/** The 6 games of round r. */
export function bbMatchesFor(r: number): BMatch[] {
  const rand = rng(Math.imul((r | 0) + 7919, 0x85ebca6b));
  const order = BB_TEAMS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return Array.from({ length: BB_PER_ROUND }, (_, m) => {
    const h = BB_TEAMS[order[m * 2]!]!, a = BB_TEAMS[order[m * 2 + 1]!]!;
    const mh = 100 * Math.exp(h.off - a.def + 0.025), ma = 100 * Math.exp(a.off - h.def);
    return { id: `b${r}-${m}`, home: h.name, away: a.name, mh, ma, line: Math.round(mh + ma) + 0.5 };
  });
}

/** Standard normal cumulative distribution (Abramowitz–Stegun). */
function phi(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

export function bbOdds(m: Pick<BMatch, "mh" | "ma" | "line">): BOdds {
  const s = SD * Math.SQRT2;
  const home = phi((m.mh - m.ma) / s);
  const over = 1 - phi((m.line - (m.mh + m.ma)) / s);
  const price = (p: number) => Math.max(105, Math.floor(100 / (p * (1 + MARGIN))));
  return { home: price(home), away: price(1 - home), over: price(over), under: price(1 - over) };
}

/** Play a game from a random source: four quarters, then 5-minute overtimes until someone leads. */
export function bbSimulate(m: Pick<BMatch, "mh" | "ma">, rand: () => number): BResult {
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
  const total = (mean: number) => Math.max(55, Math.round(mean + SD * normal()));
  const th = total(m.mh), ta = total(m.ma);
  // Split each team's points over the quarters.
  const split = (t: number) => {
    const w = [0, 0, 0, 0].map(() => 0.8 + rand() * 0.4);
    const sum = w.reduce((a, b) => a + b, 0);
    const q = w.map((x) => Math.floor((t * x) / sum));
    q[3]! += t - q.reduce((a, b) => a + b, 0);
    return q;
  };
  const qh = split(th), qa = split(ta);
  const quarters = qh.map((h, i) => [h, qa[i]!] as [number, number]);
  let home = th, away = ta, ot = 0;
  while (home === away && ot < 5) {
    const h = Math.round(9 + rand() * 6), a = Math.round(9 + rand() * 6);
    quarters.push([h, a]);
    home += h;
    away += a;
    ot++;
  }
  if (home === away) home += 1;
  return { home, away, quarters, ot };
}

export const bbWon = (outcome: keyof BOdds, r: Pick<BResult, "home" | "away">, line: number) =>
  outcome === "home" ? r.home > r.away : outcome === "away" ? r.away > r.home : outcome === "over" ? r.home + r.away > line : r.home + r.away < line;
export const bbPickLabel = (outcome: keyof BOdds, m: Pick<BMatch, "home" | "away" | "line">) =>
  outcome === "home" ? `${m.home} to win` : outcome === "away" ? `${m.away} to win` : `${outcome === "over" ? "Over" : "Under"} ${m.line} points`;
