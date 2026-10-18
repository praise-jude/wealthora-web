/**
 * Betting rules shared by the browser (bet slip preview) and the server (the only place that decides anything).
 * Money is whole kobo. Odds are decimal odds x100 held as whole numbers (185 = 1.85), so no rounding surprises.
 */

export const K = 100;
/** Demo balance every member starts with (₦10,000 of play money). Not real money and cannot be withdrawn. */
export const PLAY_GRANT = 10_000 * K;
export const MIN_STAKE = 100 * K;
export const MAX_STAKE = 5_000 * K;
export const MAX_LEGS = 20;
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
export const SPORTS = ["Football", "Basketball", "Tennis", "Ice Hockey", "American Football", "MMA", "Boxing"] as const;
export type Sport = (typeof SPORTS)[number];
export type Family = "1x2" | "dc" | "dnb" | "ml" | "ou" | "btts" | "ht1x2" | "hc" | "cs" | "oe" | "hts" | "ats" | "gs" | "bk" | "cd" | "h1ou" | "htft" | "h1cs" | "mw";
export type Market = { key: string; family: Family; line: number | null };
/** Score at half time, needed only to settle first-half markets. */
export type HalfTime = { home: number; away: number } | null;

const PLAIN: Family[] = ["1x2", "dc", "dnb", "ml", "btts", "ht1x2", "cs", "oe", "hts", "ats", "gs", "bk", "htft", "h1cs"];
/** First-half markets: settled from the half-time score (h1ou15 = first-half goals 1.5, htft = half time / full time, h1cs = half-time score). */
export const HALF_FAMILIES: Family[] = ["ht1x2", "h1ou", "htft", "h1cs"];

/**
 * Event markets: settled from match events (goalscorers, cards), not from the final score. The score settlement leaves them
 * open; src/server/playerstats.ts settles them when the match's event data is in. gs = anytime goalscorer and bk = player to
 * be booked (outcome = the player's id), cd35 = total cards over/under 3.5.
 */
export const EVENT_FAMILIES: Family[] = ["gs", "bk", "cd", "mw"];
/** Minute markets: m10 / m15 / m20 = the result of the goals scored up to and including that minute (settled from goal minutes). */
export const MINUTE_LINES = [10, 15, 20];
export const isEventMarket = (market: string) => EVENT_FAMILIES.includes(parseMarket(market)?.family as Family);
/** Player markets list their players from the prices, not from a fixed outcome list. */
export const isPlayerMarket = (market: string) => market === "gs" || market === "bk";
/** Player names by id, for labels (filled on the server from the players table and in the browser from the page data). */
const PLAYER_NAMES = new Map<string, string>();
export function rememberPlayers(names: Record<string, string>) {
  for (const [id, name] of Object.entries(names)) PLAYER_NAMES.set(id, name);
}
export const playerName = (id: string) => PLAYER_NAMES.get(id) ?? "Player";
/** Display order of markets on a fixture. */
const ORDER: Family[] = ["1x2", "ml", "dc", "dnb", "ou", "btts", "hts", "ats", "oe", "hc", "ht1x2", "h1ou", "htft", "h1cs", "mw", "cs", "gs", "cd", "bk"];

export function parseMarket(key: string): Market | null {
  if ((PLAIN as string[]).includes(key)) return { key, family: key as Family, line: null };
  const ou = /^ou(\d{1,4})$/.exec(key);
  if (ou) {
    const tenths = Number(ou[1]);
    // Half lines only, so a total can never land exactly on the line.
    return tenths % 10 === 5 ? { key, family: "ou", line: tenths / 10 } : null;
  }
  const h1 = /^h1ou(\d{1,2})$/.exec(key);
  if (h1) {
    const tenths = Number(h1[1]);
    return tenths % 10 === 5 ? { key, family: "h1ou", line: tenths / 10 } : null;
  }
  const mw = /^m(\d{2})$/.exec(key);
  if (mw) return MINUTE_LINES.includes(Number(mw[1])) ? { key, family: "mw", line: Number(mw[1]) } : null;
  const cd = /^cd(\d{1,3})$/.exec(key);
  if (cd) {
    const tenths = Number(cd[1]);
    return tenths % 10 === 5 ? { key, family: "cd", line: tenths / 10 } : null;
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
  if (family === "cd") return `cd${tenths}`;
  if (family === "h1ou") return `h1ou${tenths}`;
  if (family === "mw") return `m${Math.round(line ?? 10)}`;
  if (family === "hc") return `hc${(line ?? 0) < 0 ? "-" : "+"}${tenths}`;
  return family;
}

const unitOf = (sport?: string) => (sport === "Basketball" || sport === "American Football" ? "points" : sport === "Tennis" ? "sets" : sport === "MMA" || sport === "Boxing" ? "rounds" : "goals");
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** Correct-score outcomes offered per sport (home–away). Tennis is best-of-three set betting. */
export const CORRECT_SCORES: Partial<Record<Sport, string[]>> = {
  Football: ["1-0", "2-0", "2-1", "3-0", "3-1", "3-2", "0-0", "1-1", "2-2", "3-3", "0-1", "0-2", "1-2", "0-3", "1-3", "2-3"],
  Tennis: ["2-0", "2-1", "1-2", "0-2"],
};
/** Half-time correct scores offered (any other half-time score makes every pick lose). */
export const HALF_SCORES = ["0-0", "1-0", "0-1", "1-1", "2-0", "0-2", "2-1", "1-2", "2-2", "3-0", "0-3"];
/** Half time / full time outcomes: h = home, d = draw, a = away, first letter the half-time result. */
export const HTFT = ["hh", "hd", "ha", "dh", "dd", "da", "ah", "ad", "aa"];
const htftLabel = (o: string) => o.split("").map((c) => (c === "h" ? "1" : c === "d" ? "X" : "2")).join("/");

/** The outcomes of a market, with the short label shown on its odds button. */
export function outcomesOf(market: string, sport?: string): { key: string; label: string }[] {
  const m = parseMarket(market);
  if (!m) return [];
  const three = [{ key: "home", label: "1" }, { key: "draw", label: "X" }, { key: "away", label: "2" }];
  const two = [{ key: "home", label: "1" }, { key: "away", label: "2" }];
  switch (m.family) {
    case "1x2":
    case "ht1x2":
    case "mw":
      return three;
    case "h1ou":
      return [{ key: "over", label: "Over" }, { key: "under", label: "Under" }];
    case "htft":
      return HTFT.map((o) => ({ key: o, label: htftLabel(o) }));
    case "h1cs":
      return HALF_SCORES.map((s) => ({ key: s, label: s.replace("-", "–") }));
    case "dc":
      return [{ key: "1x", label: "1X" }, { key: "12", label: "12" }, { key: "x2", label: "X2" }];
    case "dnb":
    case "ml":
      return two;
    case "ou":
    case "cd":
      return [{ key: "over", label: "Over" }, { key: "under", label: "Under" }];
    case "gs":
    case "bk":
      // One outcome per player, taken from the match's prices.
      return [];
    case "btts":
    case "hts":
    case "ats":
      return [{ key: "yes", label: "Yes" }, { key: "no", label: "No" }];
    case "oe":
      return [{ key: "odd", label: "Odd" }, { key: "even", label: "Even" }];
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
    case "gs":
      return "Anytime goalscorer";
    case "bk":
      return "Player to be booked";
    case "cd":
      return `Total cards ${m.line}`;
    case "hts":
      return "Home team to score";
    case "ats":
      return "Away team to score";
    case "oe":
      return `Total ${unitOf(sport)}: odd or even`;
    case "ht1x2":
      return "First-half result";
    case "h1ou":
      return `First-half goals ${m.line}`;
    case "htft":
      return "Half time / full time";
    case "h1cs":
      return "Half-time correct score";
    case "mw":
      return `Result after ${m.line} minutes`;
    case "hc":
      return `Handicap (home ${signed(m.line!)})`;
    case "cs":
      return sport === "Tennis" ? "Set betting" : "Correct score";
  }
}

/** Every outcome must be priced for a market to be offered, except correct score, where any number of scores can be. */
export const partialMarket = (market: string) => ["cs", "gs", "bk", "h1cs"].includes(parseMarket(market)?.family ?? "");

/** Markets an admin can price for each sport. `lines` are the lines the form starts with; the admin can change them. */
export const SPORT_MARKETS: Record<Sport, { family: Family; lines?: number[] }[]> = {
  Football: [{ family: "1x2" }, { family: "dc" }, { family: "dnb" }, { family: "ou", lines: [0.5, 1.5, 2.5, 3.5, 4.5] }, { family: "btts" }, { family: "hts" }, { family: "ats" }, { family: "oe" }, { family: "hc", lines: [-1, 1, -1.5] }, { family: "ht1x2" }, { family: "h1ou", lines: [0.5, 1.5, 2.5] }, { family: "htft" }, { family: "h1cs" }, { family: "mw", lines: MINUTE_LINES }, { family: "cs" }, { family: "gs" }, { family: "bk" }, { family: "cd" }],
  Basketball: [{ family: "ml" }, { family: "hc", lines: [-5.5] }, { family: "ou", lines: [165.5] }],
  Tennis: [{ family: "ml" }, { family: "hc", lines: [-1.5] }, { family: "ou", lines: [2.5] }, { family: "cs" }],
  // Moneyline sports (no draw in the main market): winner, plus a total where the sport has a score.
  "Ice Hockey": [{ family: "ml" }, { family: "ou", lines: [5.5] }, { family: "hc", lines: [-1.5] }],
  "American Football": [{ family: "ml" }, { family: "ou", lines: [44.5] }, { family: "hc", lines: [-3.5] }],
  MMA: [{ family: "ml" }],
  Boxing: [{ family: "ml" }],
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
    case "h1ou":
      return `First half: ${outcome === "over" ? "Over" : "Under"} ${m.line} goals`;
    case "htft": {
      const s = (c: string | undefined) => (c === "h" ? home : c === "a" ? away : "Draw");
      return `HT/FT: ${s(outcome[0])} / ${s(outcome[1])}`;
    }
    case "h1cs":
      return `Half-time score ${outcome.replace("-", "–")}`;
    case "mw":
      return outcome === "draw" ? `Draw after ${m.line} minutes` : `${side(outcome)} ahead after ${m.line} minutes`;
    case "dc":
      return outcome === "1x" ? `${home} or draw` : outcome === "x2" ? `Draw or ${away}` : `${home} or ${away}`;
    case "dnb":
      return `${side(outcome)} (draw no bet)`;
    case "ou":
      return `${outcome === "over" ? "Over" : "Under"} ${m.line} ${unitOf(sport)}`;
    case "btts":
      return outcome === "yes" ? "Both teams to score" : "Both teams not to score";
    case "gs":
      return `${playerName(outcome)} to score (anytime)`;
    case "bk":
      return `${playerName(outcome)} to be booked`;
    case "cd":
      return `${outcome === "over" ? "Over" : "Under"} ${m.line} cards`;
    case "hts":
      return outcome === "yes" ? `${home} to score` : `${home} not to score`;
    case "ats":
      return outcome === "yes" ? `${away} to score` : `${away} not to score`;
    case "oe":
      return `${outcome === "odd" ? "Odd" : "Even"} total ${unitOf(sport)}`;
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
  // Event markets are never settled from the score (see EVENT_FAMILIES); callers skip them.
  if (!m || EVENT_FAMILIES.includes(m.family)) return "void";
  if (m.family !== "cs" && !outcomesOf(market).some((o) => o.key === outcome)) return "void";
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
    case "hts":
      return (home > 0 ? "yes" : "no") === outcome ? "won" : "lost";
    case "ats":
      return (away > 0 ? "yes" : "no") === outcome ? "won" : "lost";
    case "oe":
      return ((home + away) % 2 === 1 ? "odd" : "even") === outcome ? "won" : "lost";
    case "gs":
    case "bk":
    case "cd":
      return "void";
    case "ht1x2":
      if (!ht) return "void";
      return outcome === winner(ht.home, ht.away) ? "won" : "lost";
    case "h1ou":
      if (!ht) return "void";
      return (ht.home + ht.away > m.line! ? "over" : "under") === outcome ? "won" : "lost";
    case "htft": {
      if (!ht || !HTFT.includes(outcome)) return "void";
      const c = (r: string) => (r === "home" ? "h" : r === "away" ? "a" : "d");
      return outcome === c(winner(ht.home, ht.away)) + c(result) ? "won" : "lost";
    }
    case "h1cs":
      if (!ht || !/^\d{1,2}-\d{1,2}$/.test(outcome)) return "void";
      return outcome === `${ht.home}-${ht.away}` ? "won" : "lost";
    case "mw":
      // Settled from goal minutes (settleMinuteMarkets), never from the final score.
      return "void";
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
export type BetLimits = { minStake: number; maxStake: number; maxPayout: number; liveMaxStake?: number; liveDelayMs?: number };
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
/** Extra winnings by number of qualifying picks, in basis points (500 = 5%): the built-in table, topping out at 200% for 20 picks. */
export const BOOST_TABLE: [legs: number, bps: number][] = [
  [5, 500], [6, 800], [7, 1000], [8, 1500], [9, 2000], [10, 2500], [11, 3000], [12, 4000], [13, 5000], [14, 6000], [15, 7500], [16, 9000], [17, 11000],
  [18, 13000], [19, 15000], [20, 20000],
];
/** The top of the built-in table, in %. Admin → Settings "Acca boost: top boost" scales the whole table (e.g. 300 = 1.5 × every step). */
export const BOOST_TOP_PCT = 200;

/** The boost for these picks (0 = none). Only picks at 1.20 or more count. `topPct` is the boost for the full 20 picks. */
export function boostBps(odds: number[], topPct: number = BOOST_TOP_PCT): number {
  const n = odds.filter((o) => o >= BOOST_MIN_ODDS).length;
  let bps = 0;
  for (const [legs, b] of BOOST_TABLE) if (n >= legs) bps = b;
  return Math.floor((bps * Math.max(0, topPct)) / BOOST_TOP_PCT);
}
/** The scale a placed bet's boost was worked out with (top % of the table), from what it was given, so settlement uses the same table. */
export function boostTopOf(storedBps: number, odds: number[]): number {
  const base = boostBps(odds);
  return base > 0 ? (storedBps * BOOST_TOP_PCT) / base : BOOST_TOP_PCT;
}

// ---------- Flexi Cut ----------
/**
 * Flexi Cut: an accumulator that still wins with up to `cut` losing picks, for a lower payout. The payout is the full accumulator's
 * payout times the chance every pick wins divided by the chance at most `cut` lose (chances read from the odds), so it costs the
 * house no more than the accumulator itself. The same amount is paid whether 0 or `cut` picks lose.
 */
export const FLEX_RULES: { cut: number; minLegs: number }[] = [{ cut: 1, minLegs: 3 }, { cut: 2, minLegs: 5 }, { cut: 3, minLegs: 8 }];
export function flexFactor(odds: number[], cut: number): number {
  if (cut <= 0) return 1;
  // at[j] = chance exactly j picks lose so far (j up to cut).
  let at = [1, ...Array(cut).fill(0)] as number[];
  let all = 1;
  for (const o of odds) {
    const p = Math.min(1, 100 / o);
    all *= p;
    const next = at.map((v, j) => v * p + (j > 0 ? at[j - 1]! * (1 - p) : 0));
    at = next;
  }
  const atMost = at.reduce((s, v) => s + v, 0);
  return atMost > 0 ? all / atMost : 1;
}
/** What a Flexi Cut bet pays if it wins (kobo, rounded down). With no more picks than the cut it is just the stake back. */
export function flexPayout(stake: number, odds: number[], cut: number): number {
  if (odds.length <= cut) return stake;
  return Math.floor(rawPayout(stake, odds) * flexFactor(odds, cut));
}

// ---------- System bets ----------
/** System bets: every combination of `k` picks from the n on the slip is its own accumulator; the stake is split evenly between them. */
export const SYSTEM_MIN_LEGS = 3;
export const SYSTEM_MAX_LEGS = 8;
export function combos(n: number, k: number): number[][] {
  const out: number[][] = [];
  const pick = (start: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc);
    for (let i = start; i <= n - (k - acc.length); i++) pick(i + 1, [...acc, i]);
  };
  if (k >= 1 && k <= n) pick(0, []);
  return out;
}
export const systemLines = (n: number, k: number) => combos(n, k).length;
/** What a system bet pays back for these leg results (void picks count as 1.00; a line with a lost pick pays nothing). */
function systemPay(stake: number, odds: (number | null)[], k: number): number {
  const lines = combos(odds.length, k);
  if (!lines.length) return 0;
  let total = BigInt(0);
  for (const line of lines) {
    if (line.some((i) => odds[i] === null)) continue;
    const o = line.map((i) => odds[i]!);
    total += BigInt(stake) * product(o) / scale(o.length);
  }
  return toNumber(total / BigInt(lines.length));
}
/** The most a system bet can pay: every pick wins. */
export const systemPotential = (stake: number, odds: number[], k: number) => systemPay(stake, odds, k);

/** Add the boost to a payout. The boost is paid on the winnings only (payout minus stake), never on the stake. */
export function withBoost(stake: number, payout: number, bps: number): number {
  if (bps <= 0 || payout <= stake) return payout;
  return payout + toNumber((BigInt(payout - stake) * BigInt(bps)) / BigInt(10_000));
}

export type BetKind = {
  /** Placed with a free bet: winnings are paid, the stake is not. */ free?: boolean;
  /** Accumulator boost applies. */ boosted?: boolean;
  /** Bet Builder: one price (x100) for all the picks together, paid only if every pick wins. */ builderOdds?: number | null;
  /** The boost table's top % the bet was placed with (Admin → Settings), so settlement pays the same scale. */ boostTop?: number;
  /** Flexi Cut: the bet still wins with up to this many losing picks. */ cut?: number | null;
  /** System bet: every combination of this many picks is its own line. */ system?: number | null;
};

/** What a bet would pay if every pick won, before the maximum-payout check. */
export function potentialFor(stake: number, odds: number[], kind: BetKind = {}): number {
  const base = rawPayout(stake, odds);
  if (kind.system) return systemPotential(stake, odds, kind.system);
  if (kind.cut) return flexPayout(stake, odds, kind.cut);
  const boosted = kind.boosted ? withBoost(stake, base, boostBps(odds, kind.boostTop)) : base;
  return kind.free ? Math.max(0, boosted - stake) : boosted;
}

/**
 * Final state of a bet from its legs. Any lost leg loses the bet. Void legs drop out (count as odds 1.00).
 * All legs void = stake returned (a free bet returns nothing here; the free bet itself is given back).
 * Returns null while it still depends on a leg that is not decided. `cap` is the most the bet may pay (what it showed when placed).
 */
export function betOutcome(stake: number, legs: { odds: number; status: string }[], kind: BetKind = {}, cap: number = MAX_PAYOUT): { status: "won" | "lost" | "void"; payout: number } | null {
  const lost = legs.filter((l) => l.status === "lost").length;
  const decided = legs.every((l) => l.status === "won" || l.status === "void" || l.status === "lost");
  // System bet: lost once every line has a losing pick; otherwise it waits for every pick, then pays the lines that came in.
  if (kind.system) {
    if (lost > legs.length - kind.system) return { status: "lost", payout: 0 };
    if (!decided) return null;
    if (legs.every((l) => l.status === "void")) return { status: "void", payout: stake };
    const pay = Math.min(systemPay(stake, legs.map((l) => (l.status === "lost" ? null : l.status === "void" ? 100 : l.odds)), kind.system), cap);
    return pay > 0 ? { status: "won", payout: pay } : { status: "lost", payout: 0 };
  }
  // Flexi Cut: up to `cut` losing picks are allowed; the payout is worked out on the picks that weren't cancelled.
  if (kind.cut) {
    if (lost > kind.cut) return { status: "lost", payout: 0 };
    if (!decided) return null;
    const live = legs.filter((l) => l.status !== "void").map((l) => l.odds);
    if (live.length === 0) return { status: "void", payout: stake };
    return { status: "won", payout: Math.min(flexPayout(stake, live, kind.cut), cap) };
  }
  if (lost) return { status: "lost", payout: 0 };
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

// ---------- Bought insurance ----------
/**
 * Insurance a member can buy on any accumulator of 3+ picks: if exactly one pick loses (and the rest win), the stake comes back in
 * cash. The fee is the chance of exactly one pick losing (read from the odds) times the stake, plus 25%, rounded up to the naira.
 * Not offered when it would cost more than half the stake.
 */
export const INSURE_MIN_LEGS = 3;
export function insuranceFee(stake: number, odds: number[]): number | null {
  if (odds.length < INSURE_MIN_LEGS || stake <= 0) return null;
  const p = odds.map((o) => Math.min(1, 100 / o));
  let one = 0;
  for (let i = 0; i < p.length; i++) one += (1 - p[i]!) * p.reduce((acc, v, j) => (j === i ? acc : acc * v), 1);
  const fee = Math.ceil((stake * one * 1.25) / 100) * 100;
  return fee > 0 && fee <= stake / 2 ? fee : null;
}
