/**
 * Betting rules shared by the browser (bet slip preview) and the server (the only place that decides anything).
 * Money is whole kobo. Odds are decimal odds x100 held as whole numbers (185 = 1.85), so no rounding surprises.
 */

export const K = 100;
/** Demo balance every member starts with (₦10,000 of play money). Not real money and cannot be withdrawn. */
export const PLAY_GRANT = 10_000 * K;
export const MIN_STAKE = 100 * K;
export const MAX_STAKE = 5_000 * K;
export const MAX_LEGS = 10;
export const MAX_PAYOUT = 1_000_000 * K;
export const MIN_ODDS = 101;
export const MAX_ODDS = 100_000;

export type MarketKey = "1x2" | "ou25" | "btts";
export type LegResult = "won" | "lost" | "void";
/** In-play betting on a live fixture stops by itself this long after kick-off, in case nobody stops it by hand. */
export const LIVE_WINDOW_MIN = 150;
/** A bet on a match that is being played waits this long and is then re-checked, so a goal can't be beaten to the price change. */
export const IN_PLAY_DELAY_MS = 5_000;

export const MARKETS: { key: MarketKey; label: string; outcomes: { key: string; label: string }[] }[] = [
  { key: "1x2", label: "Match result", outcomes: [{ key: "home", label: "1" }, { key: "draw", label: "X" }, { key: "away", label: "2" }] },
  { key: "ou25", label: "Total goals 2.5", outcomes: [{ key: "over", label: "Over" }, { key: "under", label: "Under" }] },
  { key: "btts", label: "Both teams to score", outcomes: [{ key: "yes", label: "Yes" }, { key: "no", label: "No" }] },
];

export const SPORTS = ["Football", "Basketball", "Tennis"] as const;

export const selectionId = (fixtureId: string, market: string, outcome: string) => `sel${fixtureId}${market}${outcome}`;

/** "Arsenal to win", "Draw", "Over 2.5 goals" … shown on the slip and stored on the bet so history never changes. */
export function pickLabel(market: string, outcome: string, home: string, away: string): string {
  if (market === "1x2") return outcome === "home" ? `${home} to win` : outcome === "away" ? `${away} to win` : "Draw";
  if (market === "ou25") return outcome === "over" ? "Over 2.5 goals" : "Under 2.5 goals";
  if (market === "btts") return outcome === "yes" ? "Both teams to score" : "Both teams not to score";
  return `${market} ${outcome}`;
}

/** Did this pick win, given the final score? Unknown markets are void (stake returned), never guessed. */
export function resolveOutcome(market: string, outcome: string, home: number, away: number): LegResult {
  if (market === "1x2") {
    const actual = home > away ? "home" : home < away ? "away" : "draw";
    return outcome === actual ? "won" : "lost";
  }
  if (market === "ou25") {
    if (outcome !== "over" && outcome !== "under") return "void";
    return (home + away > 2 ? "over" : "under") === outcome ? "won" : "lost";
  }
  if (market === "btts") {
    if (outcome !== "yes" && outcome !== "no") return "void";
    return (home > 0 && away > 0 ? "yes" : "no") === outcome ? "won" : "lost";
  }
  return "void";
}

const product = (odds: number[]) => odds.reduce((p, o) => p * BigInt(o), BigInt(1));
const scale = (n: number) => BigInt(100) ** BigInt(n);
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const toNumber = (n: bigint) => Number(n > SAFE ? SAFE : n);

/** Stake and payout rules. Admins change them in Admin → Settings; these are the built-in starting values (kobo). */
export type BetLimits = { minStake: number; maxStake: number; maxPayout: number };
export const DEFAULT_LIMITS: BetLimits = { minStake: MIN_STAKE, maxStake: MAX_STAKE, maxPayout: MAX_PAYOUT };

/** Combined decimal odds x100 of several legs (rounded down). No legs = 100 (1.00). */
export function combinedOdds(odds: number[]): number {
  if (odds.length === 0) return 100;
  return toNumber(product(odds) / scale(odds.length - 1));
}

/** What the legs pay back, stake included, in kobo (rounded down), before any limit. */
export function rawPayout(stake: number, odds: number[]): number {
  return toNumber((BigInt(stake) * product(odds)) / scale(odds.length));
}

/** What a winning bet pays back, stake included, in kobo (rounded down, capped at `cap`). */
export function payoutFor(stake: number, odds: number[], cap: number = MAX_PAYOUT): number {
  return Math.min(rawPayout(stake, odds), cap);
}

// ---------- Accumulator boost ----------
/** A pick only counts towards the boost when its odds are at least this (1.20), so it can't be padded with near-certainties. */
export const BOOST_MIN_ODDS = 120;
/** Extra winnings by number of qualifying picks, in basis points (500 = 5%). */
export const BOOST_TABLE: [legs: number, bps: number][] = [[5, 500], [6, 800], [7, 1000], [8, 1500], [9, 2000], [10, 2500]];

/** The boost for these picks (0 = none). Only picks at 1.20 or more count. */
export function boostBps(odds: number[]): number {
  const n = odds.filter((o) => o >= BOOST_MIN_ODDS).length;
  let bps = 0;
  for (const [legs, b] of BOOST_TABLE) if (n >= legs) bps = b;
  return bps;
}

/** Add the boost to a payout. The boost is paid on the winnings only (payout minus stake), never on the stake. */
export function withBoost(stake: number, payout: number, bps: number): number {
  if (bps <= 0 || payout <= stake) return payout;
  return payout + toNumber((BigInt(payout - stake) * BigInt(bps)) / BigInt(10_000));
}

export type BetKind = { /** Placed with a free bet: winnings are paid, the stake is not. */ free?: boolean; /** Accumulator boost applies. */ boosted?: boolean };

/** What a bet would pay if every pick won, before the maximum-payout check. */
export function potentialFor(stake: number, odds: number[], kind: BetKind = {}): number {
  const base = rawPayout(stake, odds);
  const boosted = kind.boosted ? withBoost(stake, base, boostBps(odds)) : base;
  return kind.free ? Math.max(0, boosted - stake) : boosted;
}

/**
 * Final state of a bet from its legs. Any lost leg loses the bet. Void legs drop out (count as odds 1.00).
 * All legs void = stake returned (a free bet returns nothing here; the free bet itself is given back).
 * Returns null while it still depends on a leg that is not decided. `cap` is the most the bet may pay (what it showed when placed).
 */
export function betOutcome(stake: number, legs: { odds: number; status: string }[], kind: BetKind = {}, cap: number = MAX_PAYOUT): { status: "won" | "lost" | "void"; payout: number } | null {
  if (legs.some((l) => l.status === "lost")) return { status: "lost", payout: 0 };
  if (legs.some((l) => l.status !== "won" && l.status !== "void")) return null;
  const won = legs.filter((l) => l.status === "won").map((l) => l.odds);
  if (won.length === 0) return { status: "void", payout: kind.free ? 0 : stake };
  return { status: "won", payout: Math.min(potentialFor(stake, won, kind), cap) };
}

/**
 * What a bet can be cashed out for right now, in kobo, or null when it can't be.
 * Fair value = what the bet would pay x the chance it still wins (placed odds / current odds of the picks still to play),
 * less the cash-out margin. Never more than the bet could pay. Boosts are not included in a cash-out.
 */
export function cashOutValue(stake: number, legs: { odds: number; status: string; current?: number }[], marginPct: number, cap: number): number | null {
  if (legs.some((l) => l.status === "lost")) return null;
  const open = legs.filter((l) => l.status === "open");
  if (open.length === 0 || open.some((l) => !l.current || l.current < MIN_ODDS)) return null;
  const won = legs.filter((l) => l.status === "won");
  const margin = Math.min(90, Math.max(0, Math.round(marginPct)));
  const top = BigInt(stake) * product(won.map((l) => l.odds)) * product(open.map((l) => l.odds)) * BigInt(100 - margin);
  const bottom = scale(won.length) * product(open.map((l) => l.current!)) * BigInt(100);
  const value = Math.min(toNumber(top / bottom), cap);
  return value > 0 ? value : null;
}

export const formatOdds = (odds: number) => (odds / 100).toFixed(2);

/** "1.85" → 185. Returns null if it isn't a sensible price. */
export function parseOdds(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const v = Math.round(Number(t) * 100);
  return v >= MIN_ODDS && v <= MAX_ODDS ? v : null;
}
