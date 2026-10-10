/**
 * Wealthora AI Tips: free daily football predictions on a public page (no betting, no money).
 *
 * How a tip is chosen: for each of today's football matches (Lagos day) the bookmaker prices are turned into a scoring model
 * (expected goals for each side, margin removed: the same model as Bet Builder, lib/builder.ts). From it come the chances of the
 * common markets (result, double chance, goals 1.5/2.5/3.5, both teams to score); the match's tip is its most likely outcome
 * between 55% and 85% (so not a coin flip, and not something nobody would bother to tip). The best of the day are published.
 * The AI only writes the one-line reason, from the model's own numbers: it is told not to invent form, injuries or news.
 *
 * Every tip is graded on the final score, and the record (hits and misses) is shown honestly. Tips are never "sure": the page
 * shows each tip's chance.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { getMany, isConflict, list, listAll, nowIso, op, Q, transact, update, withLock, type Row } from "./appwrite.ts";
import { aiAnswer } from "./assistant.ts";
import { aiOff } from "./gamecontrols.ts";
import { isDemoFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { pickLabel, resolveOutcome, selectionId } from "../lib/betting.ts";
import { fitGoals, jointChance } from "../lib/builder.ts";

export const TIPS_PER_DAY = 10;
const MIN_CHANCE = 0.55, MAX_CHANCE = 0.85;
const CANDIDATES: [string, string][] = [
  ["1x2", "home"], ["1x2", "away"], ["dc", "1x"], ["dc", "x2"], ["ou25", "over"], ["ou25", "under"], ["ou15", "over"], ["ou35", "under"], ["btts", "yes"], ["btts", "no"],
];

type TipRow = {
  day: string; fixture_id: string; match: string; league: string; starts_at: string; market: string; outcome: string; label: string; chance: number;
  odds: number | null; xg: string; reason: string | null; result: string; score: string | null; created_at: string; settled_at: string | null;
};
export type Tip = {
  id: string; day: string; match: string; league: string; startsAt: string; label: string; chance: number; odds: number | null; xg: string;
  reason: string | null; result: string; score: string | null;
};

export const tipsDay = (now = Date.now()) => new Date(now + 3_600_000).toISOString().slice(0, 10);
const dayEnd = (day: string) => Date.parse(`${day}T00:00:00+01:00`) + 86_400_000;
const view = (r: { $id: string } & TipRow): Tip => ({
  id: r.$id, day: r.day, match: r.match, league: r.league, startsAt: r.starts_at, label: r.label, chance: r.chance, odds: r.odds, xg: r.xg, reason: r.reason, result: r.result, score: r.score,
});

/** The model's tip for one match, or null if it has no clear one. */
export function tipFor(prices: Record<string, number>, home: string, away: string) {
  const h = prices["1x2:home"], d = prices["1x2:draw"], a = prices["1x2:away"];
  if (!h || !d || !a) return null;
  const ou = prices["ou25:over"] && prices["ou25:under"] ? { over: prices["ou25:over"]!, under: prices["ou25:under"]! } : null;
  const goals = fitGoals({ home: h, draw: d, away: a }, ou);
  let best: { market: string; outcome: string; chance: number; score: number } | null = null;
  for (const [market, outcome] of CANDIDATES) {
    const chance = jointChance([{ market, outcome }], goals);
    if (chance < MIN_CHANCE || chance > MAX_CHANCE) continue;
    // Fans want a winner or a goals call more than a "safe" double chance: those count a little extra when choosing.
    const score = chance + (market === "1x2" ? 0.1 : market === "ou25" || market === "btts" ? 0.06 : 0);
    if (!best || score > best.score) best = { market, outcome, chance, score };
  }
  if (!best) return null;
  return { market: best.market, outcome: best.outcome, chance: best.chance, label: pickLabel(best.market, best.outcome, home, away), odds: prices[`${best.market}:${best.outcome}`] ?? null, goals };
}

/** Make today's tips once (more can be added later in the day for matches added since). Returns how many were added. */
export async function ensureTips(now = Date.now()): Promise<number> {
  // Switched off in Admin → Games → Game controls: make no new tips (finished ones are still graded).
  if (await aiOff("tips")) return 0;
  const day = tipsDay(now);
  return withLock(`tips:${day}`, async () => {
    const have = await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.limit(200)]);
    if (have.length >= TIPS_PER_DAY) return 0;
    const fixtures = (await listAll<FixtureRow>("fixtures", [
      Q.equal("status", "open"), Q.gt("starts_at", new Date(now + 10 * 60_000).toISOString()), Q.lt("starts_at", new Date(dayEnd(day)).toISOString()), Q.limit(400),
    ])).filter((f) => f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check" && !have.some((t) => t.fixture_id === f.$id));
    if (!fixtures.length) return 0;
    const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtures.map((f) => f.$id)), Q.limit(20_000)]);
    const prices = new Map<string, Record<string, number>>();
    for (const s of sels) {
      if (s.status !== "open") continue;
      const m = prices.get(s.fixture_id) ?? {};
      m[`${s.market}:${s.outcome}`] = s.odds;
      prices.set(s.fixture_id, m);
    }
    const picks = fixtures
      .map((f) => ({ f, t: tipFor(prices.get(f.$id) ?? {}, f.home, f.away) }))
      .filter((x): x is { f: Row<FixtureRow>; t: NonNullable<ReturnType<typeof tipFor>> } => x.t !== null)
      .sort((a, b) => b.t.chance - a.t.chance)
      // The feed can list a match twice: one tip per pairing.
      .filter((x, i, all) => !have.some((t) => t.match === `${x.f.home} v ${x.f.away}`) && all.findIndex((y) => y.f.home === x.f.home && y.f.away === x.f.away) === i)
      .slice(0, TIPS_PER_DAY - have.length);
    if (!picks.length) return 0;
    const reasons = await writeReasons(picks.map(({ f, t }) => ({ match: `${f.home} v ${f.away}`, tip: t.label, chance: Math.round(t.chance * 100), xg: `${t.goals.lh.toFixed(1)}-${t.goals.la.toFixed(1)}` })));
    const at = nowIso();
    let added = 0;
    for (const [i, { f, t }] of picks.entries()) {
      try {
        await transact([
          op.create("ai_tips", `tp${f.$id}`.slice(0, 80), {
            day, fixture_id: f.$id, match: `${f.home} v ${f.away}`, league: f.league, starts_at: f.starts_at, market: t.market, outcome: t.outcome, label: t.label,
            chance: Math.round(t.chance * 1000), odds: t.odds, xg: `${t.goals.lh.toFixed(1)}–${t.goals.la.toFixed(1)}`, reason: reasons[i] ?? null, result: "pending", score: null,
            created_at: at, settled_at: null,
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
  // Paused totally: nothing runs (grading catches up by itself when switched back on).
  if (await aiOff("tips")) return 0;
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
    } else if (now - Date.parse(t.starts_at) > 3 * 86_400_000) result = "void";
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

export async function tipsFor(day: string): Promise<Tip[]> {
  const rows = await listAll<TipRow>("ai_tips", [Q.equal("day", day), Q.limit(100)]);
  return rows.map(view).sort((a, b) => b.chance - a.chance);
}

/** Hits and misses over the last `days` days (void tips left out), and the latest graded tips. */
export async function tipsRecord(days = 30, now = Date.now()) {
  const since = tipsDay(now - days * 86_400_000);
  const rows = await listAll<TipRow>("ai_tips", [Q.gte("day", since), Q.notEqual("result", "pending"), Q.limit(5000)]);
  const won = rows.filter((r) => r.result === "won").length, lost = rows.filter((r) => r.result === "lost").length;
  const { rows: recent } = await list<TipRow>("ai_tips", [Q.notEqual("result", "pending"), Q.notEqual("result", "void"), Q.desc("starts_at"), Q.limit(12)]);
  return { won, lost, rate: won + lost ? Math.round((won / (won + lost)) * 100) : null, recent: recent.map(view) };
}
