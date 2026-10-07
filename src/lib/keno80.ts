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
