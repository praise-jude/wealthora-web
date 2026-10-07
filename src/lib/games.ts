/**
 * Instant games maths, shared by the server and the browser: Dice, Plinko, Wheel, Mines, Keno, Slots, Horse Racing and
 * Heads or Tails. Multipliers are kept x100 (194 = 1.94x). Every game returns about 97% of stakes over time (Wheel 96.5%);
 * the server draws all randomness.
 */
export const GAMES = ["dice", "plinko", "wheel", "mines", "keno", "slots", "race", "coin", "roulette", "hilo", "blackjack", "baccarat", "scratch", "penalty", "poker", "dragon"] as const;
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
/** Slots by risk level (x100). Each returns about 97%: higher risk, bigger edges, smaller middle. */
export const PLINKO_RISK: Record<"low" | "medium" | "high", number[]> = {
  low: PLINKO_SLOTS,
  medium: [1300, 300, 130, 65, 40, 65, 130, 300, 1300],
  high: [2900, 400, 150, 25, 20, 25, 150, 400, 2900],
};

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

// ---------- Roulette: European wheel, 0–36 ----------
export const RED = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
/** Wheel order of a European wheel, for drawing it. */
export const WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const ROULETTE_BETS = ["red", "black", "odd", "even", "low", "high", "d1", "d2", "d3", "c1", "c2", "c3"] as const;
export const rouletteLabel = (b: string) =>
  b.startsWith("n:") ? `Number ${b.slice(2)}` : ({ red: "Red", black: "Black", odd: "Odd", even: "Even", low: "1–18", high: "19–36", d1: "1st 12", d2: "2nd 12", d3: "3rd 12", c1: "Column 1", c2: "Column 2", c3: "Column 3" } as Record<string, string>)[b] ?? b;
/** Is `b` a bet we take? "n:0".."n:36" or one of ROULETTE_BETS. */
export const rouletteValid = (b: string) => (ROULETTE_BETS as readonly string[]).includes(b) || /^n:(\d|[12]\d|3[0-6])$/.test(b);
/** Multiplier x100 for bet `b` when the ball lands on `n` (0 loses every outside bet). Pays 36/37 = 97.3%. */
export function rouletteMultiplier(b: string, n: number): number {
  if (b.startsWith("n:")) return Number(b.slice(2)) === n ? 3600 : 0;
  if (n === 0) return 0;
  const hit =
    b === "red" ? RED.includes(n) : b === "black" ? !RED.includes(n) : b === "odd" ? n % 2 === 1 : b === "even" ? n % 2 === 0 : b === "low" ? n <= 18 : b === "high" ? n >= 19
    : b[0] === "d" ? Math.ceil(n / 12) === Number(b[1]) : b[0] === "c" ? ((n - 1) % 3) + 1 === Number(b[1]) : false;
  return hit ? (b[0] === "d" || b[0] === "c" ? 300 : 200) : 0;
}

// ---------- Cards (Hi-Lo and Blackjack): ranks 1 (ace) to 13 (king), suits 0–3; an endless shoe ----------
export type Card = { r: number; s: number };
export const RANK = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUIT = ["♠", "♥", "♦", "♣"];

/** Hi-Lo: chance (out of 13) that the next card is higher-or-same / lower-or-same than `r`. */
export const hiloChance = (r: number, guess: "hi" | "lo") => (guess === "hi" ? 14 - r : r);
/** Hi-Lo multiplier x100 after a run of right guesses: 97% of the fair odds of the whole run (the edge is taken once). */
export function hiloMultiplier(steps: { from: number; guess: "hi" | "lo" }[]): number {
  let m = RTP / 100;
  for (const st of steps) m *= 13 / hiloChance(st.from, st.guess);
  return Math.floor(m * 100 + 1e-6);
}

/** Blackjack hand value; aces count 11 when that doesn't bust. */
export function handValue(cards: Card[]): { total: number; soft: boolean } {
  let total = 0, aces = 0;
  for (const c of cards) {
    total += c.r === 1 ? 11 : Math.min(10, c.r);
    if (c.r === 1) aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}
export const isBlackjack = (cards: Card[]) => cards.length === 2 && handValue(cards).total === 21;

// ---------- Baccarat: Punto Banco with the standard third-card rules ----------
export const bacValue = (c: Card) => (c.r >= 10 ? 0 : c.r);
export const bacTotal = (cards: Card[]) => cards.reduce((t, c) => t + bacValue(c), 0) % 10;
/** Play out a coup from a card source. Returns both hands. */
export function baccaratCoup(next: () => Card): { player: Card[]; banker: Card[] } {
  const player = [next(), next()], banker = [next(), next()];
  const p = bacTotal(player), b = bacTotal(banker);
  if (p >= 8 || b >= 8) return { player, banker };
  let third: Card | null = null;
  if (p <= 5) {
    third = next();
    player.push(third);
  }
  const bt = bacTotal(banker);
  const v = third ? bacValue(third) : null;
  const bankerDraws =
    v === null ? bt <= 5 : bt <= 2 ? true : bt === 3 ? v !== 8 : bt === 4 ? v >= 2 && v <= 7 : bt === 5 ? v >= 4 && v <= 7 : bt === 6 ? v === 6 || v === 7 : false;
  if (bankerDraws) banker.push(next());
  return { player, banker };
}
/** Player pays 2x, Banker 1.95x (5% commission), Tie 9x; a tie returns Player and Banker bets. */
export function baccaratMultiplier(bet: "player" | "banker" | "tie", player: Card[], banker: Card[]): number {
  const p = bacTotal(player), b = bacTotal(banker);
  if (p === b) return bet === "tie" ? 900 : 100;
  if (bet === "tie") return 0;
  return (bet === "player") === p > b ? (bet === "player" ? 200 : 195) : 0;
}

// ---------- Scratch cards: match 3 amounts ----------
/** Prize (multiplier x100) and its weight out of 100,000 cards; the rest win nothing. Pays back 97.0%. */
export const SCRATCH_PRIZES: [number, number][] = [[100, 15_000], [200, 10_000], [300, 5_000], [500, 3_000], [1000, 1_200], [2000, 500], [10_000, 70], [100_000, 3]];

// ---------- Penalty shootout: 5 kicks, the keeper guesses one of three corners ----------
export const PENALTY_KICKS = 5;
/** Multiplier x100 after `goals` goals in a row: 97% × (3/2)^goals. */
export const penaltyMultiplier = (goals: number) => Math.floor(97 * 1.5 ** goals + 1e-6);

// ---------- Lucky 6: pick 6 of 48, 12 balls drawn every 5 minutes ----------
export const LOTTO_MS = 5 * 60_000;
export const LOTTO_NUMBERS = 48;
export const LOTTO_PICK = 6;
export const LOTTO_DRAWN = 12;
/** Balls appear one by one over this long after the draw time. */
export const LOTTO_SHOW_MS = 24_000;
/** Multiplier x100 by numbers matched (from the hypergeometric odds; returns 96.9%). */
export const LOTTO_PAYS: Record<number, number> = { 2: 120, 3: 230, 4: 700, 5: 3800, 6: 41500 };
/** Draw n takes place at the end of its 5-minute window; bets close 10 seconds before. */
export const lottoDrawAt = (n: number) => (n + 1) * LOTTO_MS;
export const lottoDrawFor = (t: number) => Math.floor(t / LOTTO_MS);
export const LOTTO_CLOSE_MS = 10_000;

// ---------- Video Poker: Jacks or Better (8/5), one 52-card deck per hand ----------
export const POKER_HANDS = ["Royal Flush", "Straight Flush", "Four of a Kind", "Full House", "Flush", "Straight", "Three of a Kind", "Two Pair", "Jacks or Better"] as const;
/** Multiplier x100 for each hand above (returns 97.3% with best play). */
export const POKER_PAYS = [80_000, 5_000, 2_500, 800, 500, 400, 300, 200, 100];
/** The best paying hand in five cards, or null. */
export function pokerHand(cards: Card[]): (typeof POKER_HANDS)[number] | null {
  const ranks = cards.map((c) => c.r).sort((a, b) => a - b);
  const counts = [...new Map(ranks.map((r) => [r, ranks.filter((x) => x === r).length])).values()].sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0]!.s);
  const unique = new Set(ranks).size === 5;
  const wheel = ranks.join() === "1,2,3,4,5";
  const broadway = ranks.join() === "1,10,11,12,13";
  const straight = unique && (ranks[4]! - ranks[0]! === 4 || broadway || wheel);
  if (flush && broadway) return "Royal Flush";
  if (flush && straight) return "Straight Flush";
  if (counts[0] === 4) return "Four of a Kind";
  if (counts[0] === 3 && counts[1] === 2) return "Full House";
  if (flush) return "Flush";
  if (straight) return "Straight";
  if (counts[0] === 3) return "Three of a Kind";
  if (counts[0] === 2 && counts[1] === 2) return "Two Pair";
  if (counts[0] === 2) {
    const pair = ranks.find((r) => ranks.filter((x) => x === r).length === 2)!;
    if (pair === 1 || pair >= 11) return "Jacks or Better";
  }
  return null;
}
export const pokerMultiplier = (cards: Card[]) => {
  const h = pokerHand(cards);
  return h ? POKER_PAYS[POKER_HANDS.indexOf(h)]! : 0;
};

// ---------- Dragon Tiger: one card each, higher wins (ace low); a tie returns half of Dragon/Tiger bets ----------
/** Dragon or Tiger 2x (96.2%), Tie 12x (92.3%). */
export function dragonMultiplier(bet: "dragon" | "tiger" | "tie", dragon: Card, tiger: Card): number {
  if (dragon.r === tiger.r) return bet === "tie" ? 1200 : 50;
  if (bet === "tie") return 0;
  return (bet === "dragon") === dragon.r > tiger.r ? 200 : 0;
}

export const formatMult = (x: number) => `${(x / 100).toFixed(2)}x`;
