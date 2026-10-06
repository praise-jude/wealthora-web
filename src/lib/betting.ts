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

/** Combined decimal odds x100 of several legs (rounded down). No legs = 100 (1.00). */
export function combinedOdds(odds: number[]): number {
  if (odds.length === 0) return 100;
  return Number(product(odds) / scale(odds.length - 1));
}

/** What a winning bet pays back, stake included, in kobo (rounded down, capped at MAX_PAYOUT). */
export function payoutFor(stake: number, odds: number[]): number {
  const raw = (BigInt(stake) * product(odds)) / scale(odds.length);
  return raw > BigInt(MAX_PAYOUT) ? MAX_PAYOUT : Number(raw);
}

/**
 * Final state of a bet from its legs. Any lost leg loses the bet. Void legs drop out (count as odds 1.00).
 * All legs void = stake returned. Returns null while it still depends on a leg that is not decided.
 */
export function betOutcome(stake: number, legs: { odds: number; status: string }[]): { status: "won" | "lost" | "void"; payout: number } | null {
  if (legs.some((l) => l.status === "lost")) return { status: "lost", payout: 0 };
  if (legs.some((l) => l.status !== "won" && l.status !== "void")) return null;
  const won = legs.filter((l) => l.status === "won").map((l) => l.odds);
  if (won.length === 0) return { status: "void", payout: stake };
  return { status: "won", payout: payoutFor(stake, won) };
}

export const formatOdds = (odds: number) => (odds / 100).toFixed(2);

/** "1.85" → 185. Returns null if it isn't a sensible price. */
export function parseOdds(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const v = Math.round(Number(t) * 100);
  return v >= MIN_ODDS && v <= MAX_ODDS ? v : null;
}
