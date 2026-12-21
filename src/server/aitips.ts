/**
 * Wealthora AI Tips: free daily football predictions on a public page (no betting, no money).
 *
 * How a tip is chosen: for each of today's football matches (Lagos day) the bookmaker prices are turned into a scoring model
 * (expected goals for each side, margin removed: the same model as Bet Builder, lib/builder.ts). From it come the chances of the
 * common markets (result, double chance, goals 1.5/2.5/3.5, both teams to score); the match's tip is its most likely outcome
 * between 55% and 85% (so not a coin flip, and not something nobody would bother to tip). The best of the day are published.
 * The AI only writes the one-line reason, from the model's own numbers: it is told not to invent form, injuries or news.
 *
 * Agreement filter: where our own team-strength model rates the match (prediction engine), an outcome is only tipped when the model
 * agrees with the bookmakers (its chance at most AGREE_GAP below theirs), and outcomes the model rates above their price rank
 * higher. Without the model the tip follows the bookmakers alone. The record shows the profit or loss of a level stake on every tip
 * at the price shown, so whether this works is measured, not claimed.
 *
 * Every tip is graded on the final score, and the record (hits and misses) is shown honestly. Tips are never "sure": the page
 * shows each tip's chance.
 *
 * AI Tips Pro (tipspro.ts): up to PRO_TIPS_PER_DAY more tips a day that only Pro members see. Free and Pro tips are dealt in turn
 * from the same ranked list (1st free, 2nd Pro, 3rd free...), so the free page keeps strong tips and Pro members get as many again.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, list, listAll, nowIso, op, Q, transact, update, withLock, type Row } from "./appwrite.ts";
import { aiAnswer } from "./assistant.ts";
import { aiOff } from "./gamecontrols.ts";
import { isDemoFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { pickLabel, resolveOutcome, selectionId } from "../lib/betting.ts";
import { fitGoals, jointChance } from "../lib/builder.ts";
import { blendGoals } from "../lib/ratings.ts";
import { engineTuning, modelGoals } from "./engine.ts";
import { EXTRA_RESULT_DAYS, isExtraFixture } from "./freeodds.ts";

export const TIPS_PER_DAY = 10;
export const PRO_TIPS_PER_DAY = 10;
const MIN_CHANCE = 0.55, MAX_CHANCE = 0.85;
/**
 * Pro tips are 90%+ since 21 Dec 2026 (was 85%+; owner's rule: win rate and trust first, however few tips). Backtest of 31 Oct 2026, 5,832 matches over two
 * seasons in 8 leagues: the chances are honest (rated 80–85% won 83.5%), so an 80% Pro still loses about 1 tip in 6, while 85–90% won
 * 90.4% and 90%+ won 95.7%. Those picks pay little (odds about 1.05–1.15), so they suit a 2–3 pick slip. Free tips need 65%+.
 * On a day with fewer than PRO_MIN_PER_DAY such picks, the best picks from PRO_FALLBACK_CHANCE up are used, so members still get a tip.
 */
export const PRO_MIN_CHANCE = 0.90;
const PRO_FALLBACK_CHANCE = 0.85, PRO_MAX_CHANCE = 0.96, PRO_MIN_PER_DAY = 2;
/** The first tips day under the 90%+ Pro rule (raised from 85% on 21 Dec 2026, owner's request: highest-confidence tips); the Pro record shows this rule's results on their own as well as the full history. */
export const PRO_RULE_SINCE = "2026-12-22";
/** The highest the AI's self-check may raise the Pro line. */
const PRO_MAX_LINE = 0.925;
const PRO_MIN_ODDS = 105, PRO_MAX_SAFE = 6, PRO_MAX_KIND = 2, FREE_MIN_CHANCE = 0.70;
/**
 * No tip at odds under 1.35: there the bookmaker's margin takes most of the win, so even a well-judged 75% tip loses money over
 * time (the record showed 73% hits but -14.5% at average odds 1.33 on 2026-10-15). Outcomes without a price are unaffected.
 */
const MIN_TIP_ODDS = 135;
/** The model may rate a tip at most this much below the bookmakers' chance (3 points), or the outcome isn't tipped. */
const AGREE_GAP = 0.03;
const CANDIDATES: [string, string][] = [
  ["1x2", "home"], ["1x2", "away"], ["dc", "1x"], ["dc", "x2"], ["ou25", "over"], ["ou25", "under"], ["ou15", "over"], ["ou35", "under"], ["btts", "yes"], ["btts", "no"],
];

type TipRow = {
  day: string; fixture_id: string; match: string; league: string; starts_at: string; market: string; outcome: string; label: string; chance: number;
  odds: number | null; xg: string; reason: string | null; result: string; score: string | null; created_at: string; settled_at: string | null; pro?: boolean | null;
};
export type Tip = {
  id: string; fixtureId: string; day: string; match: string; league: string; startsAt: string; label: string; chance: number; odds: number | null; xg: string;
  reason: string | null; result: string; score: string | null; pro: boolean;
  /** The market and outcome picked (e.g. "ou25" / "over"), to check a tip against a live score. */
  market: string; outcome: string;
};

export const tipsDay = (now = Date.now()) => new Date(now + 3_600_000).toISOString().slice(0, 10);
const dayEnd = (day: string) => Date.parse(`${day}T00:00:00+01:00`) + 86_400_000;
const view = (r: { $id: string } & TipRow): Tip => ({
  id: r.$id, fixtureId: r.fixture_id, day: r.day, match: r.match, league: r.league, startsAt: r.starts_at, label: r.label, chance: r.chance, odds: r.odds, xg: r.xg, reason: r.reason, result: r.result, score: r.score, pro: Boolean(r.pro), market: r.market, outcome: r.outcome,
});

/** The model's tip for one match, or null if it has no clear one. */
/** "Safe" markets: likely but dull to share. At most MAX_SAFE of them a day. */
const SAFE = new Set(["dc", "ou15", "ou35"]);
export const MAX_SAFE = 3;

/**
 * The model's tip options for one match, best first: every outcome between 55% and 85%, ranked by chance with a bonus for a match
 * winner (+0.12) or a 2.5-goals / both-teams-to-score call (+0.08), so those win over a "safe" pick unless the safe one is far likelier.
 */
export function tipOptions(prices: Record<string, number>, home: string, away: string, model: { lh: number; la: number } | null = null, weight = 0, minOdds = MIN_TIP_ODDS, calK = 1, maxChance = MAX_CHANCE) {
  const h = prices["1x2:home"], d = prices["1x2:draw"], a = prices["1x2:away"];
  if (!h || !d || !a) return [];
  const ou = prices["ou25:over"] && prices["ou25:under"] ? { over: prices["ou25:over"]!, under: prices["ou25:under"]! } : null;
  const market = fitGoals({ home: h, draw: d, away: a }, ou);
  // With our own model for this match (prediction engine), chances come from the blend of the market and the model.
  const goals = model && weight > 0 ? { ...market, ...blendGoals(market, model, weight) } : market;
  // Calibrated match-result chances (Admin switch "AI Tips and Pro use calibrated chances"): p^k renormalised, k from the live test.
  const cal = calK === 1 ? null : (() => {
    const p = { home: jointChance([{ market: "1x2", outcome: "home" }], goals), draw: jointChance([{ market: "1x2", outcome: "draw" }], goals), away: jointChance([{ market: "1x2", outcome: "away" }], goals) };
    const q = { home: p.home ** calK, draw: p.draw ** calK, away: p.away ** calK };
    const s = q.home + q.draw + q.away;
    return { home: q.home / s, draw: q.draw / s, away: q.away / s };
  })();
  const calibrated = (m: string, outcome: string, base: number) => {
    if (!cal) return base;
    if (m === "1x2") return cal[outcome as "home" | "draw" | "away"] ?? base;
    if (m === "dc") return outcome === "1x" ? cal.home + cal.draw : outcome === "x2" ? cal.draw + cal.away : cal.home + cal.away;
    return base;
  };
  return CANDIDATES.map(([m, outcome]) => {
    const marketChance = jointChance([{ market: m, outcome }], market);
    const modelChance = model ? jointChance([{ market: m, outcome }], model) : null;
    const odds = prices[`${m}:${outcome}`];
    return { market: m, outcome, chance: calibrated(m, outcome, jointChance([{ market: m, outcome }], goals)), marketChance, modelChance, odds };
  })
    .filter((c) => c.chance >= MIN_CHANCE && c.chance <= maxChance)
    .filter((c) => !c.odds || c.odds >= minOdds)
    // The model must not disagree: an outcome it rates well below the bookmakers is skipped.
    .filter((c) => c.modelChance === null || c.modelChance >= c.marketChance - AGREE_GAP)
    .map((c) => {
      // Value: how far the model's chance beats the price (chance × odds above 1), capped so it nudges rather than decides.
      const value = c.modelChance !== null && c.odds ? Math.max(0, Math.min(0.1, c.modelChance * (c.odds / 100) - 1)) : 0;
      return { ...c, score: c.chance + value + (c.market === "1x2" ? 0.12 : c.market === "ou25" || c.market === "btts" ? 0.08 : 0) };
    })
    .sort((x, y) => y.score - x.score)
    .map((c) => ({ market: c.market, outcome: c.outcome, chance: c.chance, safe: SAFE.has(c.market), label: pickLabel(c.market, c.outcome, home, away), odds: prices[`${c.market}:${c.outcome}`] ?? null, goals }));
}
/** The single best tip for one match (or null). */
export const tipFor = (prices: Record<string, number>, home: string, away: string) => tipOptions(prices, home, away)[0] ?? null;

/** Make today's tips once (more can be added later in the day for matches added since). Returns how many were added. */
export async function ensureTips(now = Date.now()): Promise<number> {
  // Switched off in Admin → Games → Game controls: make no new tips (finished ones are still graded).
  if (await aiOff("tips")) return 0;
  const day = tipsDay(now);
  return withLock(`tips:${day}`, async () => {
    const have = await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.limit(200)]);
    if (have.length >= TIPS_PER_DAY + PRO_TIPS_PER_DAY) return 0;
    const fixtures = (await listAll<FixtureRow>("fixtures", [
      Q.equal("status", ["open", "closed"]), Q.gt("starts_at", new Date(now + 10 * 60_000).toISOString()), Q.lt("starts_at", new Date(dayEnd(day)).toISOString()), Q.limit(400),
    ])).filter((f) => (f.status === "open" || isExtraFixture(f)) && f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check" && !have.some((t) => t.fixture_id === f.$id));
    if (!fixtures.length) return 0;
    const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtures.map((f) => f.$id)), Q.limit(20_000)]);
    const prices = new Map<string, Record<string, number>>();
    for (const s of sels) {
      if (s.status !== "open") continue;
      const m = prices.get(s.fixture_id) ?? {};
      m[`${s.market}:${s.outcome}`] = s.odds;
      prices.set(s.fixture_id, m);
    }
    // Our model's view of each match: it blends into the chances only with the weight the evidence gives it (prediction engine
    // tuner), but it always checks that it agrees with the tip (see tipOptions).
    const { weight, calK: testK } = await engineTuning().catch(() => ({ weight: 0, calK: 1 }));
    // The live calibration test feeds the tips only when an admin has switched it on (Settings → Betting features).
    // The AI's own daily check: the Pro line, any paused pick types and whether calibration has earned its place (updateTipGuard).
    const guard = await updateTipGuard(now).catch(() => tipGuard());
    // Calibrated chances: on when the AI's check says the live test has proved itself, or when an admin forces it (Settings).
    const calOn = guard.calAuto || (await get<{ value: string }>("settings", "calTips").catch(() => null))?.value === "true";
    const calK = calOn ? (testK ?? 1) : 1;
    const models = new Map<string, { lh: number; la: number } | null>();
    for (const f of fixtures) models.set(f.$id, await modelGoals(f.league, f.home, f.away).catch(() => null));
    // One tip per match (the feed can list a match twice), best matches first, and at most MAX_SAFE "safe" tips a day: a match whose
    // best tip is a safe one gets its best non-safe option instead once the day's safe tips are used up.
    type Pick = { f: Row<FixtureRow>; t: ReturnType<typeof tipOptions>[number] };
    const options = fixtures
      .map((f) => ({
        f,
        opts: tipOptions(prices.get(f.$id) ?? {}, f.home, f.away, models.get(f.$id) ?? null, weight, MIN_TIP_ODDS, calK).filter((o) => o.chance >= FREE_MIN_CHANCE && !guard.blocked.includes(`${o.market}:${o.outcome}`)),
        // Pro: options at the Pro line (85%+), or down to the fallback on a thin day (below), surest first.
        pro: tipOptions(prices.get(f.$id) ?? {}, f.home, f.away, models.get(f.$id) ?? null, weight, PRO_MIN_ODDS, calK, PRO_MAX_CHANCE).filter((o) => !isExtraFixture(f) && o.chance >= PRO_FALLBACK_CHANCE && !guard.blocked.includes(`${o.market}:${o.outcome}`)).sort((x, y) => y.chance - x.chance),
      }))
      .filter((x) => x.opts.length > 0 || x.pro.length > 0)
      .filter((x, i, all) => !have.some((t) => t.match === `${x.f.home} v ${x.f.away}`) && all.findIndex((y) => y.f.home === x.f.home && y.f.away === x.f.away) === i)
      .sort((a, b) => Math.max(b.pro[0]?.chance ?? 0, b.opts[0]?.chance ?? 0) - Math.max(a.pro[0]?.chance ?? 0, a.opts[0]?.chance ?? 0));
    // Free and Pro each get at most MAX_SAFE safe tips. Tips are dealt in turn: free when free is behind (or Pro is full), else Pro.
    const safeUsed = { free: have.filter((t) => !t.pro && SAFE.has(t.market)).length, pro: have.filter((t) => t.pro && SAFE.has(t.market)).length };
    const count = { free: have.filter((t) => !t.pro).length, pro: have.filter((t) => t.pro).length };
    const picks: (Pick & { pro: boolean })[] = [];
    // Pro first: every match with an option at the Pro line goes to Pro (its surest option) until Pro is full; free tips get the rest (65%+).
    // Variety in Pro (owner's choice, 19 Oct 2026): at most PRO_MAX_KIND tips of the same kind a day (e.g. two "Under 3.5"), so one
    // surprising high-scoring game can't sink the whole Pro list. A match whose surest kind is used up offers its next qualifying pick.
    // The Pro line as usual; only when that can't give PRO_MIN_PER_DAY Pro tips today may the best picks from the fallback be used.
    const surest = options.filter((x) => x.pro.some((o) => o.chance >= guard.proLine)).length;
    const proBar = count.pro + surest >= PRO_MIN_PER_DAY ? guard.proLine : PRO_FALLBACK_CHANCE;
    const proKinds = new Map<string, number>();
    for (const t of have.filter((x) => x.pro)) proKinds.set(`${t.market}:${t.outcome}`, (proKinds.get(`${t.market}:${t.outcome}`) ?? 0) + 1);
    for (const { f, opts, pro } of options) {
      const freeOpen = count.free < TIPS_PER_DAY, proOpen = count.pro < PRO_TIPS_PER_DAY;
      if (!freeOpen && !proOpen) break;
      const proPick = proOpen ? pro.find((o) => o.chance >= proBar && (!o.safe || safeUsed.pro < PRO_MAX_SAFE) && (proKinds.get(`${o.market}:${o.outcome}`) ?? 0) < PRO_MAX_KIND) : undefined;
      if (proPick) proKinds.set(`${proPick.market}:${proPick.outcome}`, (proKinds.get(`${proPick.market}:${proPick.outcome}`) ?? 0) + 1);
      const freePick = !proPick && freeOpen ? opts.find((o) => !o.safe || safeUsed.free < MAX_SAFE) : undefined;
      const t = proPick ?? freePick;
      if (!t) continue;
      const tier: "free" | "pro" = proPick ? "pro" : "free";
      if (t.safe) safeUsed[tier]++;
      count[tier]++;
      picks.push({ f, t, pro: tier === "pro" });
    }
    if (!picks.length) return 0;
    const reasons = await writeReasons(picks.map(({ f, t }) => ({ match: `${f.home} v ${f.away}`, tip: t.label, chance: Math.round(t.chance * 100), xg: `${t.goals.lh.toFixed(1)}-${t.goals.la.toFixed(1)}` })));
    const at = nowIso();
    let added = 0;
    for (const [i, { f, t, pro }] of picks.entries()) {
      try {
        await transact([
          op.create("ai_tips", `tp${f.$id}`.slice(0, 80), {
            day, fixture_id: f.$id, match: `${f.home} v ${f.away}`, league: f.league, starts_at: f.starts_at, market: t.market, outcome: t.outcome, label: t.label,
            chance: Math.round(t.chance * 1000), odds: t.odds, xg: `${t.goals.lh.toFixed(1)}–${t.goals.la.toFixed(1)}`, reason: reasons[i] ?? null, result: "pending", score: null,
            created_at: at, settled_at: null, pro,
          }),
        ]);
        added++;
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
    }
    return added;
  });
}

/** One line per tip from the AI, using only the numbers given. Falls back to a plain sentence when no AI is connected. */
async function writeReasons(items: { match: string; tip: string; chance: number; xg: string }[]): Promise<string[]> {
  const plain = items.map((x) => `Our model expects about ${x.xg.replace("-", "–")} goals and gives "${x.tip}" a ${x.chance}% chance.`);
  const system =
    "You write one short reason (max 22 words) for each football prediction, for a Nigerian betting tips page. Use ONLY the numbers given " +
    "(expected goals home-away, the model's chance). Never invent form, injuries, news, head-to-head or player facts. Never say sure, guaranteed, " +
    "banker, lock or certain. Plain friendly English. Reply as JSON: {\"reasons\": [\"...\", ...]} in the same order.";
  const text = await aiAnswer(system, JSON.stringify(items)).catch(() => null);
  if (!text) return plain;
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { reasons?: unknown[] };
    const banned = /\b(sure|guarantee|certain|lock|banker|can't lose|cannot lose)\b/i;
    return items.map((_, i) => {
      const r = json.reasons?.[i];
      return typeof r === "string" && r.length > 10 && r.length < 220 && !banned.test(r) ? r.trim() : plain[i]!;
    });
  } catch {
    return plain;
  }
}

/** Grade tips whose match has a result (void match = void; no result 3 days after kick-off = void). */
export async function gradeTips(now = Date.now()): Promise<number> {
  // Grading runs even while AI tips are switched off: it only marks tips already given (no AI is used), so none stay "waiting".
  const open = await listAll<TipRow>("ai_tips", [Q.equal("result", "pending"), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(500)]);
  if (!open.length) return 0;
  const fx = await getMany<FixtureRow>("fixtures", open.map((t) => t.fixture_id));
  let n = 0;
  for (const t of open) {
    const f = fx.get(t.fixture_id);
    let result: string | null = null, score: string | null = null;
    if (!f || f.status === "void") result = "void";
    else if (f.status === "settled" && f.home_score != null && f.away_score != null) {
      const r = resolveOutcome(t.market, t.outcome, f.home_score, f.away_score);
      result = r === "won" ? "won" : r === "lost" ? "lost" : "void";
      score = `${f.home_score}–${f.away_score}`;
    } else if (now - Date.parse(t.starts_at) > (isExtraFixture(f) ? EXTRA_RESULT_DAYS + 1 : 3) * 86_400_000) result = "void";
    if (!result) continue;
    await update("ai_tips", t.$id, { result, score, settled_at: nowIso() });
    n++;
  }
  return n;
}

/** The bet-slip selections for some tips (for "Bet this tip"), in the order given. */
export async function tipSelections(ids: string[]): Promise<string[]> {
  const rows = await getMany<TipRow>("ai_tips", ids);
  return ids.flatMap((id) => {
    const t = rows.get(id);
    return t && t.result === "pending" ? [selectionId(t.fixture_id, t.market, t.outcome)] : [];
  });
}

/** A day's tips, likeliest first. Pro tips only with `withPro` (for Pro members and the Pro channel). */
export async function tipsFor(day: string, withPro = false): Promise<Tip[]> {
  const rows = await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.limit(100)]);
  return rows.map(view).filter((t) => withPro || !t.pro).sort((a, b) => b.chance - a.chance);
}

/** How many Pro tips a day has (shown, locked, to members without Pro). */
export const proTipCount = async (day: string) => (await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.limit(100)])).filter((t) => t.pro).length;

/**
 * The Pro accumulator: the 4 likeliest tips still to play (free and Pro, one per match, kicking off at least 10 minutes from now),
 * with the chance all four win together and the combined odds where every pick has a price.
 */
export function proAcca(tips: Tip[], now = Date.now()) {
  const legs = tips
    .filter((t, i, all) => t.result === "pending" && Date.parse(t.startsAt) > now + 10 * 60_000 && all.findIndex((x) => x.match === t.match) === i)
    .sort((a, b) => b.chance - a.chance)
    .slice(0, 4);
  if (legs.length < 4) return null;
  return {
    legs,
    chance: legs.reduce((p, t) => p * (t.chance / 1000), 1),
    odds: legs.every((t) => t.odds) ? Math.round(legs.reduce((p, t) => p * (t.odds! / 100), 1) * 100) : null,
  };
}

/** Hits and misses over the last `days` days (void tips left out), and the latest graded tips. */
export async function tipsRecord(days = 30, now = Date.now()) {
  const since = tipsDay(now - days * 86_400_000);
  const rows = await listAll<TipRow>("ai_tips", [Q.gte("day", since), Q.notEqual("result", "pending"), Q.limit(5000)]);
  const won = rows.filter((r) => r.result === "won").length, lost = rows.filter((r) => r.result === "lost").length;
  // Level stakes: ₦1,000 on every graded tip that had a price, at that price. profit in naira, roi as a share of the stakes.
  const priced = rows.filter((r) => r.odds && (r.result === "won" || r.result === "lost"));
  const profit = priced.reduce((t, r) => t + (r.result === "won" ? 1000 * (r.odds! / 100 - 1) : -1000), 0);
  const money = priced.length ? { bets: priced.length, staked: priced.length * 1000, profit: Math.round(profit), roi: profit / (priced.length * 1000), avgOdds: priced.reduce((t, r) => t + r.odds! / 100, 0) / priced.length } : null;
  const { rows: recent } = await list<TipRow>("ai_tips", [Q.notEqual("result", "pending"), Q.notEqual("result", "void"), Q.desc("starts_at"), Q.limit(12)]);
  return { won, lost, rate: won + lost ? Math.round((won / (won + lost)) * 100) : null, recent: recent.map(view), money };
}

// ---------- Self-correction (owner's choice, 19 Oct 2026) ----------
/**
 * Once a day, before the tips are made, the AI checks its own record and adjusts:
 *  - Weak pick types: a kind of pick (market + side, e.g. "ou25:under") with 30+ graded tips in 60 days that wins at least 10 points
 *    less than it claimed, and too far below to be chance (one-sided z ≤ −1.65), is paused for free and Pro tips; so is one with only
 *    8+ tips that is 20+ points below with z ≤ −1.65 (a clear failure doesn't wait for 30). It comes back when
 *    its record is no longer clearly below.
 *  - The Pro line: 90% to start. With 20+ graded Pro tips under the current rule, a win rate under 90% raises it 2.5 points (at most 92.5%); 96%+ eases it back;
 *    82% or better lowers it 5 points (never under 70%). In between it stays.
 * Kept in the settings row "tipGuard"; Admin → AI Tips Live shows it.
 */
export type TipGuard = { v?: number; proLine: number; blocked: string[]; note: string; at: string | null; pro30: { n: number; won: number } | null; calAuto?: boolean; calTest?: { n: number; cal: number; book: number } | null };
const GUARD = "tipGuard";
/** Bumped when the rules change, so the day's check runs again at once under the new rules (3: the 85% Pro rule; 4: faster pause of a failing pick type; 5: the 90% Pro rule). */
const GUARD_V = 5;
const NO_GUARD: TipGuard = { proLine: PRO_MIN_CHANCE, blocked: [], note: "No checks yet.", at: null, pro30: null };

export async function tipGuard(): Promise<TipGuard> {
  const r = await get<{ value: string }>("settings", GUARD).catch(() => null);
  try {
    const g = r ? { ...NO_GUARD, ...(JSON.parse(r.value) as Partial<TipGuard>) } : NO_GUARD;
    // A line saved under an older, lower rule never goes below today's minimum.
    return { ...g, proLine: Math.min(PRO_MAX_LINE, Math.max(PRO_MIN_CHANCE, g.proLine)) };
  } catch {
    return NO_GUARD;
  }
}

export async function updateTipGuard(now = Date.now()): Promise<TipGuard> {
  const prev = await tipGuard();
  if (prev.at && prev.v === GUARD_V && tipsDay(Date.parse(prev.at)) === tipsDay(now)) return prev; // once a day (and again after a rule change)
  const rows = await listAll<TipRow>("ai_tips", [Q.gte("day", tipsDay(now - 60 * 86_400_000)), Q.equal("result", ["won", "lost"]), Q.limit(5000)]);
  // Weak pick types.
  const kinds = new Map<string, { n: number; won: number; said: number }>();
  for (const t of rows) {
    const k = `${t.market}:${t.outcome}`;
    const s = kinds.get(k) ?? { n: 0, won: 0, said: 0 };
    s.n++; s.won += t.result === "won" ? 1 : 0; s.said += t.chance / 1000;
    kinds.set(k, s);
  }
  const blocked: string[] = [];
  const notes: string[] = [];
  for (const [k, s] of kinds) {
    if (s.n < 8) continue;
    const said = s.said / s.n, rate = s.won / s.n;
    const z = (rate - said) / Math.sqrt((said * (1 - said)) / s.n);
    // 30+ tips and clearly below; or, sooner, 8+ tips and far below (20 points, z ≤ −1.65: about 1 in 20 by chance).
    // (2026-11-24, owner asked for faster self-correction: Under 3.5 won 4 of 9 against 70% claimed, z −1.68, and kept being tipped.
    // A pause is undone by itself once the record recovers, so a false alarm costs little.)
    if ((s.n >= 30 && rate <= said - 0.1 && z <= -1.65) || (rate <= said - 0.2 && z <= -1.65)) {
      blocked.push(k);
      notes.push(`${k} paused: won ${Math.round(rate * 100)}% of ${s.n} against ${Math.round(said * 100)}% claimed`);
    }
  }
  // The Pro line, judged only on Pro tips made under the current rule (from PRO_RULE_SINCE): tips from the older 70% rule must not
  // push it up (on 25 Oct 2026 they did, raising it to 82.5% overnight and leaving the day with no Pro tips at all).
  const pro = rows.filter((t) => t.pro && t.day >= tipsDay(now - 30 * 86_400_000) && t.day >= PRO_RULE_SINCE);
  const won = pro.filter((t) => t.result === "won").length;
  let proLine = prev.v === GUARD_V ? prev.proLine : PRO_MIN_CHANCE;
  if (pro.length >= 20) {
    const rate = won / pro.length;
    if (rate < 0.90 && proLine < PRO_MAX_LINE) { proLine = Math.min(PRO_MAX_LINE, Math.round((proLine + 0.025) * 1000) / 1000); notes.push(`Pro won ${Math.round(rate * 100)}% of ${pro.length}: line raised to ${Math.round(proLine * 100)}%`); }
    else if (rate >= 0.96 && proLine > PRO_MIN_CHANCE) { proLine = Math.max(PRO_MIN_CHANCE, Math.round((proLine - 0.025) * 1000) / 1000); notes.push(`Pro won ${Math.round(rate * 100)}% of ${pro.length}: line eased to ${Math.round(proLine * 100)}%`); }
  }
  // Calibration for the tips switches itself: on once the live test (engine_preds since calSince) beats the bookmakers by 0.002+
  // log loss over 100+ graded matches, off again when it doesn't.
  let calAuto = false, calTest: TipGuard["calTest"] = null;
  const tun = await engineTuning().catch(() => null);
  if (tun?.calSince && (tun.calK ?? 1) !== 1) {
    const preds = (await listAll<{ m_home: number; m_draw: number; m_away: number; b_home: number; b_draw: number; b_away: number; result: string | null }>("engine_preds", [Q.gt("starts_at", tun.calSince), Q.limit(10_000)]))
      .filter((r) => r.result === "home" || r.result === "draw" || r.result === "away");
    const ll = (h: number, d: number, a: number, y: string) => -Math.log(Math.max(1e-6, ({ home: h, draw: d, away: a } as Record<string, number>)[y]! / (h + d + a)));
    if (preds.length) {
      const cal = preds.reduce((t, r) => t + ll(r.b_home, r.b_draw, r.b_away, r.result!), 0) / preds.length;
      const book = preds.reduce((t, r) => t + ll(r.m_home, r.m_draw, r.m_away, r.result!), 0) / preds.length;
      calTest = { n: preds.length, cal, book };
      calAuto = preds.length >= 100 && book - cal >= 0.002;
      if (calAuto !== Boolean(prev.calAuto)) notes.push(`calibration for tips ${calAuto ? "switched ON" : "switched off"} (${preds.length} matches: ${cal.toFixed(3)} vs bookmakers ${book.toFixed(3)})`);
    }
  }
  const g: TipGuard = {
    v: GUARD_V, calAuto, calTest,
    proLine, blocked, at: new Date(now).toISOString(), pro30: { n: pro.length, won },
    note: notes.join(" · ") || `All pick types within their claims; Pro line ${Math.round(proLine * 100)}%${pro.length < 20 ? ` (needs 20 graded Pro tips in 30 days to move; ${pro.length} so far)` : ""}.`,
  };
  const value = JSON.stringify(g).slice(0, 3900);
  if (await get("settings", GUARD)) await update("settings", GUARD, { value, updated_at: nowIso() });
  else await create("settings", GUARD, { value, updated_by: null, updated_at: nowIso() }).catch(() => {});
  return g;
}

/**
 * The public Pro record (/pro-record): every finished Pro tip of the last `days` days, newest day first, with the win rate and the
 * money result at level stakes, for 7 and `days` days. Only graded tips (won or lost): nothing still to play is ever shown. How
 * many were withdrawn before kick-off is reported too, so the record hides nothing.
 */
export async function proRecord(days = 60, now = Date.now()) {
  const rows = await listAll<TipRow>("ai_tips", [Q.gte("day", tipsDay(now - days * 86_400_000)), Q.equal("result", ["won", "lost", "withdrawn"]), Q.limit(5000)]);
  const pro = rows.filter((r) => r.pro);
  const graded = pro.filter((r) => r.result === "won" || r.result === "lost");
  const sum = (l: TipRow[]) => {
    const won = l.filter((t) => t.result === "won").length;
    const priced = l.filter((t) => t.odds);
    const roi = priced.length ? priced.reduce((a, t) => a + (t.result === "won" ? t.odds! / 100 - 1 : -1), 0) / priced.length : null;
    return { n: l.length, won, rate: l.length ? won / l.length : null, roi };
  };
  const byDay = new Map<string, TipRow[]>();
  for (const t of graded) byDay.set(t.day, [...(byDay.get(t.day) ?? []), t]);
  // The current rule's own record, from its first day (whatever the window).
  const ruleRows = (await listAll<TipRow>("ai_tips", [Q.gte("day", PRO_RULE_SINCE), Q.equal("result", ["won", "lost"]), Q.limit(5000)])).filter((t) => t.pro);
  return {
    rule: { since: PRO_RULE_SINCE, line: PRO_MIN_CHANCE, ...sum(ruleRows) },
    all: sum(graded), week: sum(graded.filter((t) => t.day >= tipsDay(now - 7 * 86_400_000))), withdrawn: pro.filter((t) => t.result === "withdrawn").length,
    days: [...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, l]) => ({
      day, won: l.filter((t) => t.result === "won").length,
      tips: l.sort((a, b) => a.starts_at.localeCompare(b.starts_at)).map((t) => ({ match: t.match, league: t.league, label: t.label, chance: t.chance / 1000, odds: t.odds, result: t.result, score: t.score })),
    })),
  };
}

/**
 * Did the market move our way after we tipped? (The professional test of real skill.) For every tip re-checked before kick-off,
 * the chance at the re-check (latest odds) against the chance at 08:00: a tip the market later rates higher was "ahead of the
 * market". Over many tips, being ahead more often than not, by a positive average, is evidence of a real edge.
 */
export async function tipsClv(days = 30, now = Date.now()) {
  const rows = (await listAll<TipRow & { recheck_chance: number | null }>("ai_tips", [Q.gte("day", tipsDay(now - days * 86_400_000)), Q.limit(5000)]))
    .filter((t) => t.recheck_chance != null);
  const moves = rows.map((t) => (t.recheck_chance! - t.chance) / 10); // percentage points
  return {
    n: rows.length,
    ahead: moves.filter((m) => m > 0).length,
    behind: moves.filter((m) => m < 0).length,
    avg: rows.length ? moves.reduce((a, b) => a + b, 0) / rows.length : null,
    pro: rows.filter((t) => t.pro).length,
  };
}

/** Yesterday's graded tips (Lagos day), free and Pro apart, for the "share our results" message. */
export async function yesterdayResults(now = Date.now()) {
  const day = tipsDay(now - 86_400_000);
  const rows = (await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.equal("result", ["won", "lost"]), Q.limit(200)]));
  const sum = (l: TipRow[]) => ({ n: l.length, won: l.filter((t) => t.result === "won").length });
  return { day, free: sum(rows.filter((t) => !t.pro)), pro: sum(rows.filter((t) => t.pro)) };
}
