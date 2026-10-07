/**
 * Virtual Football (play money only): computer-simulated matches between made-up teams, a new round every few minutes.
 *
 * Shared by the browser and the server. The schedule and the odds of a round come from its number alone (public), so every
 * visitor sees the same matches and prices. The RESULTS are not here: they come from a secret only the server has
 * (server/virtual.ts), so nobody can work them out in advance. Odds and results use the same scoring model, so the prices are fair
 * apart from the built-in margin.
 */

export const ROUND_MS = 3 * 60_000;
/** Matches "play" for this long after kick-off, with goals appearing as they happen. */
export const PLAY_MS = 45_000;
export const MATCHES_PER_ROUND = 8;
/** House margin built into every price. */
const MARGIN = 0.08;

/** Made-up teams (no real clubs), with attack and defence ratings. */
export const TEAMS: { name: string; att: number; def: number }[] = [
  { name: "Lagos Lions", att: 0.32, def: 0.22 }, { name: "Abuja Eagles", att: 0.28, def: 0.25 }, { name: "Kano Comets", att: 0.18, def: 0.12 },
  { name: "Enugu Rangers XI", att: 0.15, def: 0.2 }, { name: "Port City Sharks", att: 0.22, def: 0.1 }, { name: "Ibadan Royals", att: 0.08, def: 0.15 },
  { name: "Benin Bronze", att: 0.05, def: 0.05 }, { name: "Jos Highlanders", att: 0.0, def: 0.12 }, { name: "Calabar Tide", att: -0.02, def: 0.0 },
  { name: "Owerri Stars", att: -0.05, def: -0.02 }, { name: "Ilorin Falcons", att: -0.08, def: 0.05 }, { name: "Kaduna Knights", att: 0.1, def: -0.05 },
  { name: "Abeokuta Rocks", att: -0.12, def: -0.08 }, { name: "Uyo Waves", att: -0.15, def: -0.1 }, { name: "Sokoto Sultans", att: -0.2, def: -0.05 },
  { name: "Makurdi Bulls", att: -0.18, def: -0.15 },
];

/** Small fast PRNG (mulberry32): the same seed always gives the same sequence. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const roundAt = (t: number) => Math.floor(t / ROUND_MS);
/** Betting on round r is open until its kick-off, at the end of its 3-minute window. */
export const kickoffOf = (r: number) => (r + 1) * ROUND_MS;
export const settlesAt = (r: number) => kickoffOf(r) + PLAY_MS;

export type VMatch = { id: string; home: string; away: string; lh: number; la: number };
export type VOdds = Record<"home" | "draw" | "away" | "over" | "under", number>;

/** Expected goals for a pairing (home advantage included). */
function expected(h: (typeof TEAMS)[number], a: (typeof TEAMS)[number]) {
  const base = 1.32;
  return { lh: base * Math.exp(h.att - a.def + 0.18), la: base * Math.exp(a.att - h.def) };
}

/** The 8 matches of round r (every team plays once). */
export function matchesFor(r: number): VMatch[] {
  const rand = rng(Math.imul(r | 0, 0x9e3779b1));
  const order = TEAMS.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  const out: VMatch[] = [];
  for (let m = 0; m < MATCHES_PER_ROUND; m++) {
    const h = TEAMS[order[m * 2]!]!;
    const a = TEAMS[order[m * 2 + 1]!]!;
    out.push({ id: `${r}-${m}`, home: h.name, away: a.name, ...expected(h, a) });
  }
  return out;
}

const poisson = (l: number, k: number) => {
  let p = Math.exp(-l);
  for (let i = 1; i <= k; i++) p *= l / i;
  return p;
};

/** Chances of each outcome from the scoring model. */
export function chances(m: Pick<VMatch, "lh" | "la">): Record<keyof VOdds, number> {
  let home = 0, draw = 0, away = 0, under = 0;
  for (let i = 0; i <= 10; i++) {
    for (let j = 0; j <= 10; j++) {
      const p = poisson(m.lh, i) * poisson(m.la, j);
      if (i > j) home += p;
      else if (i === j) draw += p;
      else away += p;
      if (i + j <= 2) under += p;
    }
  }
  const total = home + draw + away;
  return { home: home / total, draw: draw / total, away: away / total, under, over: 1 - under };
}

/** Decimal odds x100 with the margin built in (never below 1.05). */
export function oddsFor(m: Pick<VMatch, "lh" | "la">): VOdds {
  const c = chances(m);
  const price = (p: number) => Math.max(105, Math.floor(100 / (p * (1 + MARGIN))));
  return { home: price(c.home), draw: price(c.draw), away: price(c.away), over: price(c.over), under: price(c.under) };
}

export type VResult = { home: number; away: number; goals: { minute: number; side: "home" | "away" }[] };

/** Goals from the model using a stream of random numbers (the server passes its secret stream). */
export function simulate(m: Pick<VMatch, "lh" | "la">, rand: () => number): VResult {
  const draw = (l: number) => {
    // Inverse-transform sampling from a Poisson distribution.
    let k = 0;
    let p = Math.exp(-l);
    let s = p;
    const u = rand();
    while (u > s && k < 12) {
      k++;
      p *= l / k;
      s += p;
    }
    return k;
  };
  const home = draw(m.lh);
  const away = draw(m.la);
  const goals = [
    ...Array.from({ length: home }, () => ({ minute: 1 + Math.floor(rand() * 90), side: "home" as const })),
    ...Array.from({ length: away }, () => ({ minute: 1 + Math.floor(rand() * 90), side: "away" as const })),
  ].sort((x, y) => x.minute - y.minute);
  return { home, away, goals };
}

export const VMARKETS: { key: "1x2" | "ou25"; label: string; outcomes: { key: keyof VOdds; label: string }[] }[] = [
  { key: "1x2", label: "Match result", outcomes: [{ key: "home", label: "1" }, { key: "draw", label: "X" }, { key: "away", label: "2" }] },
  { key: "ou25", label: "Goals 2.5", outcomes: [{ key: "over", label: "Over" }, { key: "under", label: "Under" }] },
];

export function vPickLabel(outcome: keyof VOdds, m: Pick<VMatch, "home" | "away">): string {
  return outcome === "home" ? `${m.home} to win` : outcome === "away" ? `${m.away} to win` : outcome === "draw" ? "Draw" : outcome === "over" ? "Over 2.5 goals" : "Under 2.5 goals";
}

export function vWon(outcome: keyof VOdds, r: Pick<VResult, "home" | "away">): boolean {
  if (outcome === "over") return r.home + r.away > 2;
  if (outcome === "under") return r.home + r.away <= 2;
  const actual = r.home > r.away ? "home" : r.home < r.away ? "away" : "draw";
  return outcome === actual;
}

/** The current time, for pages that build the round on the server. */
export const clockNow = () => Date.now();
