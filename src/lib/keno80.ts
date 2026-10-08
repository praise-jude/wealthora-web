/**
 * Keno 80: pick 1–10 numbers from 1–80; every 4 minutes 20 balls are drawn for everyone, like a TV lottery. Pay tables are
 * worked out from the hypergeometric odds to return about 97% for every number of picks (all 10 of 10 pays 10,000x).
 */
export const K80_NUMBERS = 80;
export const K80_DRAWN = 20;
export const K80_MS = 4 * 60_000;
export const K80_CLOSE_MS = 10_000;
/** Balls appear one by one over this long after the draw. */
export const K80_SHOW_MS = 30_000;
/** K80_PAYS[picks][hits] = multiplier x100. */
export const K80_PAYS: Record<number, Record<number, number>> = {
  1: { 1: 388 },
  2: { 2: 1613 },
  3: { 2: 469, 3: 2300 },
  4: { 2: 240, 3: 730, 4: 4700 },
  5: { 3: 646, 4: 2500, 5: 19500 },
  6: { 3: 365, 4: 1000, 5: 4900, 6: 45500 },
  7: { 4: 950, 5: 3300, 6: 19000, 7: 205000 },
  8: { 4: 553, 5: 1500, 6: 6500, 7: 42500, 8: 530000 },
  9: { 5: 1473, 6: 4900, 7: 24000, 8: 185000, 9: 1000000 },
  10: { 5: 849, 6: 2400, 7: 9600, 8: 54000, 9: 475000, 10: 1000000 },
};
export const k80DrawAt = (n: number) => (n + 1) * K80_MS;
export const k80DrawFor = (t: number) => Math.floor(t / K80_MS);

/**
 * Lotto 5/90, the classic Nigerian lottery format: pick 1 to 5 numbers from 1–90; every 5 minutes 5 balls are drawn. Pay tables
 * return about 90% for every number of picks; all 5 of 5 pays 100,000x (up to the payout limit).
 */
export const L90_PAYS: Record<number, Record<number, number>> = {
  1: { 1: 1620 },
  2: { 1: 280, 2: 24000 },
  3: { 2: 10000, 3: 210000 },
  4: { 2: 4800, 3: 60000, 4: 2000000 },
  5: { 2: 3100, 3: 20000, 4: 500000, 5: 10000000 },
};

/** The draw games that share one engine (balls from the virtual-games secret, tickets on a fixed clock). */
export type DrawKey = "keno80" | "lotto90";
export type DrawGame = { key: DrawKey; name: string; numbers: number; drawn: number; maxPick: number; ms: number; closeMs: number; showMs: number; pays: Record<number, Record<number, number>>; top: string };
export const DRAW_GAMES: Record<DrawKey, DrawGame> = {
  keno80: { key: "keno80", name: "Keno 80", numbers: K80_NUMBERS, drawn: K80_DRAWN, maxPick: 10, ms: K80_MS, closeMs: K80_CLOSE_MS, showMs: K80_SHOW_MS, pays: K80_PAYS, top: "10,000x" },
  lotto90: { key: "lotto90", name: "Lotto 5/90", numbers: 90, drawn: 5, maxPick: 5, ms: 5 * 60_000, closeMs: 10_000, showMs: 15_000, pays: L90_PAYS, top: "100,000x" },
};
export const drawAt = (g: DrawGame, n: number) => (n + 1) * g.ms;
export const drawFor = (g: DrawGame, t: number) => Math.floor(t / g.ms);
export const isDrawKey = (k: unknown): k is DrawKey => k === "keno80" || k === "lotto90";
