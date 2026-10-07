/**
 * Instant games maths, shared by the server and the browser: Dice, Plinko, Wheel and Mines. Multipliers are kept x100
 * (194 = 1.94x). Every game returns about 97% of stakes over time (Wheel 96.5%); the server draws all randomness.
 */
export const GAMES = ["dice", "plinko", "wheel", "mines"] as const;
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

export const formatMult = (x: number) => `${(x / 100).toFixed(2)}x`;
