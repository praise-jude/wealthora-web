/**
 * Rocket (crash game) maths shared by the server and the browser. The multiplier starts at 1.00x when the rocket takes off and
 * grows as e^(GROWTH × seconds): 2x after about 10 s, 10x after 33 s, 100x after 66 s. Multipliers are kept x100 (250 = 2.50x).
 */
export const GROWTH = 0.07;
/** Betting window before take-off, and the pause after a crash before the next window opens. */
export const BET_WINDOW_MS = 8_000;
export const PAUSE_MS = 3_000;
/** Highest crash point (1000x), and the house edge: P(crash ≥ x) = (1 − edge) / x. */
export const MAX_CRASH = 100_000;
export const HOUSE_EDGE_PCT = 3;
export const MIN_AUTO = 101;

/** The multiplier (x100) after `ms` of flight. */
export const multiplierAt = (ms: number): number => (ms <= 0 ? 100 : Math.floor(100 * Math.exp((GROWTH * ms) / 1000)));
/** How long the rocket flies before reaching `x` (x100), in ms. */
export const msToReach = (x: number): number => (x <= 100 ? 0 : Math.ceil((Math.log(x / 100) / GROWTH) * 1000));
/** A crash point from a uniform random number in [0, 1). */
export const crashFrom = (u: number): number => Math.min(MAX_CRASH, Math.max(100, Math.floor((100 - HOUSE_EDGE_PCT) / (1 - u))));
export const formatX = (x: number) => `${(x / 100).toFixed(2)}x`;
