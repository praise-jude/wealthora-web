/**
 * Scheduled virtual races, like betting-shop screens: Greyhounds (6 dogs every 2 minutes), Horses (8 runners every 3
 * minutes) and Ludo Race (the four Ludo colours race their pieces home every 2 minutes). Each race has a card of runners with win chances; odds for Win and Place come from those chances with a margin.
 * The finishing order is drawn runner by runner in proportion to the chances (the Harville model), which is exactly the model
 * the Place odds are priced from. The draw uses the server's secret (see server/vracing.ts) and is only revealed at the off.
 */
import { rng } from "./virtual.ts";

export type RaceKind = "dogs" | "horses" | "ludo";
export const RACE_KINDS: RaceKind[] = ["dogs", "horses", "ludo"];
export const MARGIN = 0.12;

export const RACE_SETUP: Record<RaceKind, { every: number; runners: number; placeTop: number; runMs: number; names: string[]; chances: number[]; label: string; noun: string }> = {
  dogs: {
    every: 120_000, runners: 6, placeTop: 2, runMs: 30_000, label: "Virtual Greyhounds", noun: "dog",
    names: ["Lagos Lightning", "Kano Comet", "Delta Dash", "Abuja Arrow", "Enugu Flash", "Jos Jet", "Benin Bolt", "Ibadan Ice", "Warri Wind", "Calabar Cruise", "Owerri Rocket", "Kaduna King"],
    chances: [30, 22, 17, 13, 10, 8],
  },
  horses: {
    every: 180_000, runners: 8, placeTop: 3, runMs: 40_000, label: "Virtual Horse Racing", noun: "horse",
    names: ["Golden Naira", "Sahel Storm", "Niger Prince", "Eko Express", "Obudu Queen", "Zuma Rock", "Lekki Breeze", "Yankari Star", "Oshun Grace", "Harmattan", "Arewa Pride", "Ikoyi Gem", "Mambilla Mist", "Ogun Thunder"],
    chances: [25, 18, 15, 12, 10, 8, 7, 5],
  },
  ludo: {
    every: 120_000, runners: 4, placeTop: 2, runMs: 30_000, label: "Ludo Race", noun: "colour",
    names: ["Red", "Green", "Yellow", "Blue"],
    chances: [31, 26, 23, 20],
  },
};
/** Ludo colours on screen. */
export const LUDO_COLOURS: Record<string, string> = { Red: "#e53935", Green: "#2e7d32", Yellow: "#fbc02d", Blue: "#1e88e5" };

export const raceAt = (kind: RaceKind, t: number) => Math.floor(t / RACE_SETUP[kind].every);
/** Race n goes off at the end of its window; bets close 5 seconds before. */
export const offAt = (kind: RaceKind, n: number) => (n + 1) * RACE_SETUP[kind].every;
export const settledAt = (kind: RaceKind, n: number) => offAt(kind, n) + RACE_SETUP[kind].runMs;
export const CLOSE_MS = 5_000;

export type Runner = { no: number; name: string; chance: number; win: number; place: number };

/** Chance (0–1) that runner i finishes in the top k, under the Harville model, from win chances p (summing to 1). */
export function topK(p: number[], i: number, k: number): number {
  const rec = (left: number[], k2: number, mass: number): number => {
    if (k2 === 0) return 0;
    let total = p[i]! / mass;
    for (const j of left) {
      if (j === i) continue;
      total += (p[j]! / mass) * rec(left.filter((x) => x !== j), k2 - 1, mass - p[j]!);
    }
    return total;
  };
  return rec(p.map((_, j) => j), k, 1);
}

/** The card for race n: runner names and chances shuffled the same way on every device and on the server. */
export function raceCardFor(kind: RaceKind, n: number): Runner[] {
  const setup = RACE_SETUP[kind];
  const r = rng(Math.imul((n | 0) + (kind === "dogs" ? 101 : kind === "ludo" ? 303 : 202), 0x27d4eb2d));
  const shuffle = <T,>(xs: T[]) => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
    return xs;
  };
  const names = shuffle([...setup.names]).slice(0, setup.runners);
  const chances = shuffle([...setup.chances]);
  const p = chances.map((c) => c / 100);
  const price = (q: number) => Math.max(101, Math.floor(100 / (q * (1 + MARGIN))));
  return names.map((name, i) => ({ no: i + 1, name, chance: chances[i]!, win: price(p[i]!), place: price(topK(p, i, setup.placeTop)) }));
}

/** Finishing order (runner indexes, winner first), drawn one place at a time in proportion to the chances. */
export function finishOrder(card: Runner[], rand: () => number): number[] {
  const left = card.map((_, i) => i);
  const order: number[] = [];
  while (left.length) {
    const mass = left.reduce((s, i) => s + card[i]!.chance, 0);
    let x = rand() * mass;
    let pick = left[left.length - 1]!;
    for (const i of left) if ((x -= card[i]!.chance) < 0) {
      pick = i;
      break;
    }
    order.push(pick);
    left.splice(left.indexOf(pick), 1);
  }
  return order;
}

export const wins = (market: "win" | "place", runner: number, order: number[], kind: RaceKind) =>
  market === "win" ? order[0] === runner : order.slice(0, RACE_SETUP[kind].placeTop).includes(runner);
