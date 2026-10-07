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

export type LegResult = "won" | "lost" | "void";
/** In-play betting on a live fixture stops by itself this long after kick-off, in case nobody stops it by hand. */
export const LIVE_WINDOW_MIN = 150;
/** A bet on a match that is being played waits this long and is then re-checked, so a goal can't be beaten to the price change. */
export const IN_PLAY_DELAY_MS = 5_000;

// ---------- Sports and markets ----------
/**
 * A market key is its family plus, for line markets, the line in tenths so keys stay short (they are stored in 10-character columns):
 * "ou25" = over/under 2.5, "hc-15" = home side -1.5, "hc+10" = home side +1 (three-way). The score is goals in football,
 * points in basketball and sets in tennis, so the same rules settle every sport.
 */
export const SPORTS = ["Football", "Basketball", "Tennis"] as const;
export type Sport = (typeof SPORTS)[number];
export type Family = "1x2" | "dc" | "dnb" | "ml" | "ou" | "btts" | "ht1x2" | "hc" | "cs";
export type Market = { key: string; family: Family; line: number | null };
/** Score at half time, needed only to settle first-half markets. */
export type HalfTime = { home: number; away: number } | null;

const PLAIN: Family[] = ["1x2", "dc", "dnb", "ml", "btts", "ht1x2", "cs"];
/** Display order of markets on a fixture. */
const ORDER: Family[] = ["1x2", "ml", "dc", "dnb", "ou", "btts", "hc", "ht1x2", "cs"];

export function parseMarket(key: string): Market | null {
  if ((PLAIN as string[]).includes(key)) return { key, family: key as Family, line: null };
  const ou = /^ou(\d{1,4})$/.exec(key);
  if (ou) {
    const tenths = Number(ou[1]);
    // Half lines only, so a total can never land exactly on the line.
    return tenths % 10 === 5 ? { key, family: "ou", line: tenths / 10 } : null;
  }
  const hc = /^hc([+-])(\d{1,4})$/.exec(key);
  if (hc) {
    const tenths = Number(hc[2]);
    // Whole lines are three-way (a draw on the handicap is its own outcome); half lines are two-way.
    if (tenths === 0 || (tenths % 10 !== 0 && tenths % 10 !== 5)) return null;
    return { key, family: "hc", line: ((hc[1] === "-" ? -1 : 1) * tenths) / 10 };
  }
  return null;
}

/** The key for a family and line: marketKey("ou", 2.5) = "ou25", marketKey("hc", -1.5) = "hc-15". */
export function marketKey(family: Family, line?: number | null): string {
  const tenths = Math.round(Math.abs(line ?? 0) * 10);
  if (family === "ou") return `ou${tenths}`;
  if (family === "hc") return `hc${(line ?? 0) < 0 ? "-" : "+"}${tenths}`;
  return family;
}

const unitOf = (sport?: string) => (sport === "Basketball" ? "points" : sport === "Tennis" ? "sets" : "goals");
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Correct-score outcomes offered per sport (home–away). Tennis is best-of-three set betting. */
export const CORRECT_SCORES: Partial<Record<Sport, string[]>> = {
  Football: ["1-0", "2-0", "2-1", "3-0", "3-1", "3-2", "0-0", "1-1", "2-2", "3-3", "0-1", "0-2", "1-2", "0-3", "1-3", "2-3"],
  Tennis: ["2-0", "2-1", "1-2", "0-2"],
};

/** The outcomes of a market, with the short label shown on its odds button. */
export function outcomesOf(market: string, sport?: string): { key: string; label: string }[] {
  const m = parseMarket(market);
  if (!m) return [];
  const three = [{ key: "home", label: "1" }, { key: "draw", label: "X" }, { key: "away", label: "2" }];
  const two = [{ key: "home", label: "1" }, { key: "away", label: "2" }];
  switch (m.family) {
    case "1x2":
    case "ht1x2":
      return three;
    case "dc":
      return [{ key: "1x", label: "1X" }, { key: "12", label: "12" }, { key: "x2", label: "X2" }];
    case "dnb":
    case "ml":
      return two;
    case "ou":
      return [{ key: "over", label: "Over" }, { key: "under", label: "Under" }];
    case "btts":
      return [{ key: "yes", label: "Yes" }, { key: "no", label: "No" }];
    case "hc":
      return Number.isInteger(m.line) ? three : two;
    case "cs":
      return (CORRECT_SCORES[sport as Sport] ?? CORRECT_SCORES.Football!).map((s) => ({ key: s, label: s.replace("-", "–") }));
  }
}

/** "Match result", "Total goals 2.5", "Handicap (home -1.5)" … */
export function marketLabel(market: string, sport?: string): string {
  const m = parseMarket(market);
  if (!m) return market;
  switch (m.family) {
    case "1x2":
      return "Match result";
    case "ml":
      return "Winner";
    case "dc":
      return "Double chance";
    case "dnb":
      return "Draw no bet";
    case "ou":
      return `Total ${unitOf(sport)} ${m.line}`;
    case "btts":
      return "Both teams to score";
    case "ht1x2":
      return "First-half result";
    case "hc":
      return `Handicap (home ${signed(m.line!)})`;
    case "cs":
      return sport === "Tennis" ? "Set betting" : "Correct score";
  }
}

/** Every outcome must be priced for a market to be offered, except correct score, where any number of scores can be. */
export const partialMarket = (market: string) => parseMarket(market)?.family === "cs";

/** Markets an admin can price for each sport. `lines` are the lines the form starts with; the admin can change them. */
export const SPORT_MARKETS: Record<Sport, { family: Family; lines?: number[] }[]> = {
  Football: [{ family: "1x2" }, { family: "dc" }, { family: "dnb" }, { family: "ou", lines: [1.5, 2.5, 3.5] }, { family: "btts" }, { family: "hc", lines: [-1] }, { family: "ht1x2" }, { family: "cs" }],
  Basketball: [{ family: "ml" }, { family: "hc", lines: [-5.5] }, { family: "ou", lines: [165.5] }],
  Tennis: [{ family: "ml" }, { family: "hc", lines: [-1.5] }, { family: "ou", lines: [2.5] }, { family: "cs" }],
};
/** The market every fixture of a sport must have. */
export const mainMarket = (sport?: string): string => (sport === "Football" || !sport ? "1x2" : "ml");

/** Can this market be offered on this sport? (Family allowed, sensible line.) */
export function marketAllowed(market: string, sport: string): boolean {
  const m = parseMarket(market);
  const specs = SPORT_MARKETS[sport as Sport];
  if (!m || !specs?.some((s) => s.family === m.family)) return false;
  if (m.line !== null && Math.abs(m.line) > 400) return false;
  // Three-way handicaps need a draw to be possible, which only football has.
  if (m.family === "hc" && Number.isInteger(m.line) && sport !== "Football") return false;
  return true;
}

/** Markets present in a fixture's prices ("market:outcome" keys), in display order. */
export function marketsIn(priceKeys: Iterable<string>): string[] {
  const set = new Set<string>();
  for (const k of priceKeys) {
    const market = k.split(":")[0]!;
    if (parseMarket(market)) set.add(market);
  }
  return [...set].sort((a, b) => {
    const x = parseMarket(a)!;
    const y = parseMarket(b)!;
    return ORDER.indexOf(x.family) - ORDER.indexOf(y.family) || (x.line ?? 0) - (y.line ?? 0);
  });
}

export const selectionId = (fixtureId: string, market: string, outcome: string) => `sel${fixtureId}${market}${outcome}`;

/** "Arsenal to win", "Draw", "Over 2.5 goals" … shown on the slip and stored on the bet so history never changes. */
export function pickLabel(market: string, outcome: string, home: string, away: string, sport?: string): string {
  const m = parseMarket(market);
  if (!m) return `${market} ${outcome}`;
  const side = (o: string) => (o === "home" ? home : o === "away" ? away : "Draw");
  switch (m.family) {
    case "1x2":
      return outcome === "home" ? `${home} to win` : outcome === "away" ? `${away} to win` : "Draw";
    case "ml":
      return `${side(outcome)} to win`;
    case "ht1x2":
      return `Half time: ${side(outcome)}`;
    case "dc":
      return outcome === "1x" ? `${home} or draw` : outcome === "x2" ? `Draw or ${away}` : `${home} or ${away}`;
    case "dnb":
      return `${side(outcome)} (draw no bet)`;
    case "ou":
      return `${outcome === "over" ? "Over" : "Under"} ${m.line} ${unitOf(sport)}`;
    case "btts":
      return outcome === "yes" ? "Both teams to score" : "Both teams not to score";
    case "hc":
      return outcome === "home" ? `${home} ${signed(m.line!)}` : outcome === "away" ? `${away} ${signed(-m.line!)}` : `Draw (${home} ${signed(m.line!)})`;
    case "cs":
      return `${sport === "Tennis" ? "Sets" : "Correct score"} ${outcome.replace("-", "–")}`;
  }
}

const winner = (home: number, away: number) => (home > away ? "home" : home < away ? "away" : "draw");

/**
 * Did this pick win, given the final score (and the half-time score, for first-half markets)?
 * Unknown markets or outcomes are void (stake returned), never guessed.
 */
export function resolveOutcome(market: string, outcome: string, home: number, away: number, ht: HalfTime = null): LegResult {
  const m = parseMarket(market);
  if (!m || (m.family !== "cs" && !outcomesOf(market).some((o) => o.key === outcome))) return "void";
  const result = winner(home, away);
  switch (m.family) {
    case "1x2":
      return outcome === result ? "won" : "lost";
    case "ml":
    case "dnb":
      // No draw to bet on: a draw returns the stake.
      return result === "draw" ? "void" : outcome === result ? "won" : "lost";
    case "dc":
      return ({ "1x": ["home", "draw"], "12": ["home", "away"], x2: ["draw", "away"] })[outcome]!.includes(result) ? "won" : "lost";
    case "ou":
      return (home + away > m.line! ? "over" : "under") === outcome ? "won" : "lost";
    case "btts":
      return (home > 0 && away > 0 ? "yes" : "no") === outcome ? "won" : "lost";
    case "ht1x2":
      if (!ht) return "void";
      return outcome === winner(ht.home, ht.away) ? "won" : "lost";
    case "hc":
      return outcome === winner(home + m.line!, away) ? "won" : "lost";
    case "cs":
      if (!/^\d{1,2}-\d{1,2}$/.test(outcome)) return "void";
      return outcome === `${home}-${away}` ? "won" : "lost";
  }
}

/**
 * Double chance and draw-no-bet prices worked out from the match-result odds: take out the bookmaker margin in those odds,
 * combine the chances, then put `marginPct` back on. Returns "market:outcome" → odds x100.
 */
export function deriveFromResult(home: number, draw: number, away: number, marginPct = 5): Record<string, number> {
  const raw = [1 / home, 1 / draw, 1 / away];
  const sum = raw[0]! + raw[1]! + raw[2]!;
  const [h, d, a] = raw.map((p) => p / sum) as [number, number, number];
  const price = (p: number) => Math.max(MIN_ODDS, Math.min(MAX_ODDS, Math.floor(100 / (p * (1 + marginPct / 100)))));
  return {
    "dc:1x": price(h + d), "dc:12": price(h + a), "dc:x2": price(d + a),
    "dnb:home": price(h / (h + a)), "dnb:away": price(a / (h + a)),
  };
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

export type BetKind = {
  /** Placed with a free bet: winnings are paid, the stake is not. */ free?: boolean;
  /** Accumulator boost applies. */ boosted?: boolean;
  /** Bet Builder: one price (x100) for all the picks together, paid only if every pick wins. */ builderOdds?: number | null;
};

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
  // Bet Builder: the picks were priced together, so they win together; a cancelled pick cancels the whole bet.
  if (kind.builderOdds) {
    if (legs.every((l) => l.status === "won")) return { status: "won", payout: Math.min(potentialFor(stake, [kind.builderOdds], { free: kind.free }), cap) };
    return { status: "void", payout: kind.free ? 0 : stake };
  }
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

/**
 * Check a set of "market:outcome" → odds prices for one fixture: every market must be one this sport offers and fully priced
 * (correct score may be partly priced). Returns the prices to save, or what is wrong in words an admin understands.
 */
export function checkPrices(sport: string, odds: Record<string, number>): { prices: Record<string, number> } | { error: string } {
  const byMarket = new Map<string, Record<string, number>>();
  for (const [k, v] of Object.entries(odds)) {
    const [market = "", outcome = ""] = k.split(":");
    if (!marketAllowed(market, sport)) return { error: `${marketLabel(market, sport)} can't be offered on ${sport}. Check the line (totals and two-way handicaps end in .5).` };
    if (!outcomesOf(market, sport).some((o) => o.key === outcome)) return { error: `${marketLabel(market, sport)}: "${outcome}" isn't one of its outcomes.` };
    if (!Number.isInteger(v) || v < MIN_ODDS || v > MAX_ODDS) return { error: `${marketLabel(market, sport)}: odds must be between 1.01 and 1000.` };
    byMarket.set(market, { ...byMarket.get(market), [outcome]: v });
  }
  const prices: Record<string, number> = {};
  for (const [market, got] of byMarket) {
    if (!partialMarket(market) && outcomesOf(market, sport).some((o) => !got[o.key])) return { error: `${marketLabel(market, sport)}: fill in every price, or leave the whole market empty to skip it.` };
    for (const [outcome, v] of Object.entries(got)) prices[`${market}:${outcome}`] = v;
  }
  return { prices };
}

/** The markets shown on a match before "More markets": the main result, the headline total, both teams to score, then the rest. */
export function featuredMarkets(markets: string[], n: number): Set<string> {
  const rank = (key: string) => {
    const m = parseMarket(key)!;
    const at = ["1x2", "ml", "ou25", "btts", "ou", "hc", "dc", "dnb", "ht1x2", "cs"].indexOf(key === "ou25" ? "ou25" : m.family);
    return at < 0 ? 99 : at;
  };
  return new Set([...markets].sort((a, b) => rank(a) - rank(b)).slice(0, n));
}

// ---------- Accumulator insurance ----------
/** Settings for acca insurance: accumulators of at least `minLegs` picks, each at `minOdds` or more, insured up to `cap` (kobo). */
export type Insurance = { minLegs: number; minOdds: number; cap: number };
/**
 * What an accumulator is insured for: if exactly one pick loses and the rest win (or are void), the member gets this back
 * (as a free bet with real money, as play money in demo). 0 = not insured.
 */
export const insuredAmount = (stake: number, odds: number[], ins: Insurance | null | undefined) =>
  ins && ins.cap > 0 && odds.length >= ins.minLegs && odds.every((o) => o >= ins.minOdds) ? Math.min(stake, ins.cap) : 0;

/** Cash out shares on offer: a quarter, half, three quarters or all of what is left of a bet (basis points). */
export const CASHOUT_PORTIONS = [2500, 5000, 7500, 10000] as const;
