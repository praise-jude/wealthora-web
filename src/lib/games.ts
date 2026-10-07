/**
 * Instant games maths, shared by the server and the browser: Dice, Plinko, Wheel, Mines, Keno, Slots, Horse Racing and
 * Heads or Tails. Multipliers are kept x100 (194 = 1.94x). Every game returns about 97% of stakes over time (Wheel 96.5%);
 * the server draws all randomness.
 */
export const GAMES = ["dice", "plinko", "wheel", "mines", "keno", "slots", "race", "coin"] as const;
export type Game = (typeof GAMES)[number];
export const RTP = 97;

// ---------- Dice: a roll from 0.00 to 99.99 ----------
/** Win chance in hundredths of a percent (5000 = 50.00%) for a target and direction. */
export const diceChance = (target: number, over: boolean) => (over ? 10_000 - target * 100 : target * 100);
/** Dice multiplier x100: 97% divided by the chance. Target is a whole number 2–98. */
export const diceMultiplier = (target: number, over: boolean) => Math.floor((RTP * 10_000) / diceChance(target, over));
export const diceWins = (roll: number, target: number, over: boolean) => (over ? roll >= target * 100 : roll < target * 100);

// ---------- Plinko: 8 rows, the ball goes left or right at each peg ----------
export const PLINKO_ROWS = 8;
/** Multiplier x100 for each landing slot (number of rights, 0–8). */
export const PLINKO_SLOTS = [560, 200, 110, 97, 50, 97, 110, 200, 560];

// ---------- Wheel: 20 equal segments ----------
export const WHEEL = [0, 120, 0, 150, 0, 120, 0, 200, 0, 150, 0, 120, 0, 600, 0, 150, 0, 120, 0, 200];

// ---------- Mines: 5×5 grid ----------
export const MINES_TILES = 25;
/** Multiplier x100 after `safe` safe tiles with `mines` mines: 97% of the fair odds of surviving that many picks. */
export function minesMultiplier(mines: number, safe: number): number {
  let m = RTP / 100;
  for (let i = 0; i < safe; i++) m *= (MINES_TILES - i) / (MINES_TILES - mines - i);
  return Math.floor(m * 100 + 1e-6); // the tiny nudge stops float error turning 24.25 into 24.24
}

// ---------- Keno: pick 1–10 numbers from 1–40, 10 are drawn ----------
export const KENO_NUMBERS = 40;
export const KENO_DRAWN = 10;
/** KENO_PAYS[picks][hits] = multiplier x100 (missing = 0). Worked out from the hypergeometric odds to return about 97%. */
export const KENO_PAYS: Record<number, Record<number, number>> = {
  1: { 1: 388 },
  2: { 1: 167, 2: 570 },
  3: { 2: 497, 3: 2400 },
  4: { 2: 259, 3: 770, 4: 4900 },
  5: { 3: 745, 4: 3000, 5: 24000 },
  6: { 3: 416, 4: 1200, 5: 6200, 6: 63500 },
  7: { 3: 267, 4: 640, 5: 2400, 6: 15500, 7: 205000 },
  8: { 4: 696, 5: 2100, 6: 10500, 7: 84000, 8: 1000000 },
  9: { 4: 447, 5: 1100, 6: 4400, 7: 27000, 8: 290000, 9: 1000000 },
  10: { 5: 1256, 6: 4100, 7: 20500, 8: 165000, 9: 1000000, 10: 1000000 },
};

// ---------- Slots: 3 reels of 28 stops ----------
export const SLOT_SYMBOLS = ["🍒", "🍋", "🍊", "🍇", "🔔", "⭐", "7️⃣"];
/** Stops per symbol on every reel (28 in all): cherries are common, sevens rare. */
export const SLOT_WEIGHTS = [7, 6, 5, 4, 3, 2, 1];
/** Three of a kind, by symbol (x100); exactly two cherries pays SLOT_TWO_CHERRIES. Returns 97.0%, a win on about 1 spin in 6. */
export const SLOT_THREE = [1000, 1500, 2500, 4000, 7500, 20000, 100000];
export const SLOT_TWO_CHERRIES = 140;
export function slotMultiplier(reels: number[]): number {
  const [a, b, c] = reels;
  if (a === b && b === c) return SLOT_THREE[a!]!;
  return reels.filter((r) => r === 0).length === 2 ? SLOT_TWO_CHERRIES : 0;
}

// ---------- Horse Racing: 6 runners, a new race card every 20 seconds ----------
export const RACE_CARD_MS = 20_000;
const HORSES = ["Lagos Thunder", "Kano Prince", "Delta Queen", "Abuja Star", "Niger Flash", "Enugu Storm", "Jos Rocket", "Calabar Gold", "Ibadan Arrow", "Benin Blaze", "Owerri Spirit", "Sokoto Wind"];
/** Win chances in % for the six runners on every card, in a different order each time. */
const CHANCES = [35, 25, 15, 12, 8, 5];
const COLOURS = ["#ef4444", "#3b82f6", "#22c55e", "#eab308", "#a855f7", "#f97316"];
export type Runner = { name: string; chance: number; odds: number; colour: string };
/** Small seeded generator so every device (and the server) builds the same card for a card number. */
function seeded(n: number) {
  let t = (n * 2654435761) >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
export const raceCardAt = (now: number) => Math.floor(now / RACE_CARD_MS);
/** The six runners of card `n`: names, win chances and odds (97% of fair odds). The winner is drawn by the server at play time. */
export function raceCard(n: number): Runner[] {
  const r = seeded(n);
  // Fisher–Yates with the seeded numbers: the same order in every browser and on the server.
  const shuffle = <T,>(xs: T[]) => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [xs[i], xs[j]] = [xs[j]!, xs[i]!];
    }
    return xs;
  };
  const names = shuffle([...HORSES]).slice(0, 6);
  const chances = shuffle([...CHANCES]);
  return names.map((name, i) => ({ name, chance: chances[i]!, odds: Math.floor((RTP * 100) / chances[i]!), colour: COLOURS[i]! }));
}

// ---------- Heads or Tails ----------
export const COIN_MULT = 194;

export const formatMult = (x: number) => `${(x / 100).toFixed(2)}x`;
