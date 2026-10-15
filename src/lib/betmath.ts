/**
 * Bet maths (sold as the Bet Maths API): pure functions, no data, no imports. Odds are decimal (2.50 = 6/4 = +150).
 * Every function validates its own input and returns { error } rather than throwing.
 */
type Err = { error: string };
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
const okOdds = (o: unknown): o is number => typeof o === "number" && Number.isFinite(o) && o > 1 && o <= 10_000;
const okStake = (s: unknown): s is number => typeof s === "number" && Number.isFinite(s) && s > 0 && s <= 1e12;

/** Greatest common divisor, for fractional odds. */
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** One price in every format: decimal, fractional, American, implied chance. */
export function convertOdds(decimal: number): Err | { decimal: number; fractional: string; american: string; impliedProbability: number } {
  if (!okOdds(decimal)) return { error: "Give decimal odds above 1, e.g. 2.5." };
  const num = Math.round((decimal - 1) * 100), den = 100, g = gcd(num, den);
  const american = decimal >= 2 ? `+${Math.round((decimal - 1) * 100)}` : `${Math.round(-100 / (decimal - 1))}`;
  return { decimal: r4(decimal), fractional: `${num / g}/${den / g}`, american, impliedProbability: r4(1 / decimal) };
}

/** Parse "6/4", "+150", "-200" or "2.5" into decimal odds. */
export function toDecimal(raw: string): Err | { decimal: number } {
  const t = raw.trim();
  let d: number;
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (frac) d = 1 + Number(frac[1]) / Number(frac[2]);
  else if (/^[+-]\d+(\.\d+)?$/.test(t)) {
    const a = Number(t);
    d = a > 0 ? 1 + a / 100 : 1 + 100 / Math.abs(a);
  } else d = Number(t);
  return okOdds(d) ? { decimal: r4(d) } : { error: 'Give odds like "2.5", "6/4", "+150" or "-200".' };
}

/** Accumulator: total odds, return and profit for a stake, chance all legs win (from the prices), optional boost. */
export function accumulator(odds: unknown[], stake: unknown, boostPct: unknown = 0): Err | { legs: number; totalOdds: number; return: number; profit: number; impliedProbability: number; boostedReturn: number | null } {
  if (!Array.isArray(odds) || odds.length < 1 || odds.length > 50 || !odds.every(okOdds)) return { error: 'Give "odds": 1 to 50 decimal prices above 1.' };
  if (!okStake(stake)) return { error: 'Give a positive "stake".' };
  const total = (odds as number[]).reduce((t, o) => t * o, 1);
  const ret = stake * total;
  const b = typeof boostPct === "number" && boostPct > 0 && boostPct <= 500 ? boostPct : 0;
  return { legs: odds.length, totalOdds: r4(total), return: r2(ret), profit: r2(ret - stake), impliedProbability: r4(1 / total), boostedReturn: b ? r2(stake + (ret - stake) * (1 + b / 100)) : null };
}

/** Bookmaker margin (overround) of a market and the fair odds without it. */
export function margin(odds: unknown[]): Err | { overround: number; marginPct: number; fairOdds: number[]; fairProbabilities: number[] } {
  if (!Array.isArray(odds) || odds.length < 2 || odds.length > 30 || !odds.every(okOdds)) return { error: 'Give "odds": every outcome of one market (2 to 30 prices).' };
  const inv = (odds as number[]).map((o) => 1 / o);
  const sum = inv.reduce((t, x) => t + x, 0);
  return { overround: r4(sum), marginPct: r2((sum - 1) * 100), fairOdds: inv.map((x) => r4(sum / x)), fairProbabilities: inv.map((x) => r4(x / sum)) };
}

/** Kelly stake: how much of a bankroll to stake when you think the chance is `probability` at these odds. fraction = 1 full, 0.5 half… */
export function kelly(probability: unknown, odds: unknown, bankroll: unknown, fraction: unknown = 1): Err | { edgePct: number; kellyPct: number; stake: number; expectedValue: number } {
  if (typeof probability !== "number" || !(probability > 0 && probability < 1)) return { error: 'Give "probability" between 0 and 1, e.g. 0.55.' };
  if (!okOdds(odds)) return { error: 'Give decimal "odds" above 1.' };
  if (!okStake(bankroll)) return { error: 'Give a positive "bankroll".' };
  const f = typeof fraction === "number" && fraction > 0 && fraction <= 1 ? fraction : 1;
  const b = odds - 1;
  const k = Math.max(0, (b * probability - (1 - probability)) / b) * f;
  return { edgePct: r2((probability * odds - 1) * 100), kellyPct: r2(k * 100), stake: r2(bankroll * k), expectedValue: r2(bankroll * k * (probability * odds - 1)) };
}

/** Every combination of `size` picks from the list (for system bets). */
function combos(n: number, k: number): number[][] {
  const out: number[][] = [];
  const pick = (start: number, acc: number[]) => {
    if (acc.length === k) return void out.push(acc.slice());
    for (let i = start; i < n; i++) {
      acc.push(i);
      pick(i + 1, acc);
      acc.pop();
    }
  };
  pick(0, []);
  return out;
}

/** System bet (e.g. 2 from 4): how many lines, total stake, and the return if every pick wins or only some do. */
export function system(odds: unknown[], size: unknown, stakePerLine: unknown, winners?: unknown[]): Err | { lines: number; totalStake: number; returnIfAllWin: number; returnIfTheseWin: number | null } {
  if (!Array.isArray(odds) || odds.length < 2 || odds.length > 12 || !odds.every(okOdds)) return { error: 'Give "odds": 2 to 12 decimal prices.' };
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > odds.length) return { error: `Give "size": how many picks per line, 1 to ${odds.length}.` };
  if (!okStake(stakePerLine)) return { error: 'Give a positive "stakePerLine".' };
  const o = odds as number[];
  const all = combos(o.length, size);
  const ret = (ok: (i: number) => boolean) => all.filter((c) => c.every(ok)).reduce((t, c) => t + stakePerLine * c.reduce((p, i) => p * o[i]!, 1), 0);
  const w = Array.isArray(winners) ? new Set(winners.filter((x): x is number => Number.isInteger(x)).map((x) => x - 1)) : null;
  return { lines: all.length, totalStake: r2(all.length * stakePerLine), returnIfAllWin: r2(ret(() => true)), returnIfTheseWin: w ? r2(ret((i) => w.has(i))) : null };
}

/** Arbitrage: given the best price for every outcome, whether a sure profit exists and how to split a total stake. */
export function arbitrage(odds: unknown[], totalStake: unknown): Err | { arbitrage: boolean; profitPct: number; stakes: number[]; guaranteedReturn: number } {
  if (!Array.isArray(odds) || odds.length < 2 || odds.length > 10 || !odds.every(okOdds)) return { error: 'Give "odds": the best price for every outcome (2 to 10).' };
  if (!okStake(totalStake)) return { error: 'Give a positive "totalStake".' };
  const inv = (odds as number[]).map((x) => 1 / x);
  const sum = inv.reduce((t, x) => t + x, 0);
  const stakes = inv.map((x) => r2((totalStake * x) / sum));
  return { arbitrage: sum < 1, profitPct: r2((1 / sum - 1) * 100), stakes, guaranteedReturn: r2(totalStake / sum) };
}
