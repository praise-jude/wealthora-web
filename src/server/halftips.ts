/**
 * First-half tips (beta, information only): each day the surest first-half picks (first-half result, first-half goals over/under
 * 0.5 and 1.5), from the same model that prices the first-half markets (each match's expected goals, fitted to its own odds).
 * They're kept apart from the main AI Tips, with their own record, because no bookmaker price checks these chances: the record
 * shows over time whether they're worth keeping. Graded from the half-time score once the match is settled.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, getMany, listAll, nowIso, Q, update } from "./appwrite.ts";
import type { FixtureRow, SelectionRow } from "./betting.ts";
import { fitGoals, halfChance } from "../lib/builder.ts";
import { pickLabel, resolveOutcome } from "../lib/betting.ts";

type HalfTipRow = { day: string; fixture_id: string; match: string; league: string; starts_at: string; market: string; outcome: string; label: string; chance: number; result: string; ht: string | null; created_at: string };
export type HalfTip = { id: string; match: string; league: string; startsAt: string; label: string; chance: number; result: string; ht: string | null };
const lagosDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);
const TIPS_PER_DAY = 5, MIN_CHANCE = 0.62, MAX_CHANCE = 0.9;
const CANDIDATES: [string, string][] = [["ht1x2", "home"], ["ht1x2", "draw"], ["ht1x2", "away"], ["h1ou5", "over"], ["h1ou5", "under"], ["h1ou15", "over"], ["h1ou15", "under"]];

/** Today's first-half tips: per match the surest pick between 62% and 90%, the 5 surest overall. Made once a day. */
export async function makeHalfTips(now = Date.now()): Promise<number> {
  const day = lagosDay(now);
  if ((await listAll<HalfTipRow>("half_tips", [Q.equal("day", day), Q.limit(1)])).length) return 0;
  const end = Date.parse(`${day}T00:00:00+01:00`) + 86_400_000;
  const fixtures = (await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now + 10 * 60_000).toISOString()), Q.lt("starts_at", new Date(end).toISOString()), Q.limit(400)]))
    .filter((f) => f.sport.toLowerCase() === "football");
  if (!fixtures.length) return 0;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtures.map((f) => f.$id)), Q.equal("market", ["1x2", "ou25"]), Q.limit(10_000)]);
  const price = (id: string, k: string) => sels.find((s) => s.fixture_id === id && `${s.market}:${s.outcome}` === k)?.odds;
  const picks: { f: (typeof fixtures)[number]; market: string; outcome: string; chance: number }[] = [];
  for (const f of fixtures) {
    const h = price(f.$id, "1x2:home"), d = price(f.$id, "1x2:draw"), a = price(f.$id, "1x2:away");
    if (!h || !d || !a) continue;
    const o = price(f.$id, "ou25:over"), u = price(f.$id, "ou25:under");
    const goals = fitGoals({ home: h, draw: d, away: a }, o && u ? { over: o, under: u } : null);
    // Every qualifying pick of the match; the choice below takes the surest with one per match and at most 2 of a kind.
    for (const [market, outcome] of CANDIDATES) {
      const chance = halfChance(market, outcome, goals);
      if (chance >= MIN_CHANCE && chance <= MAX_CHANCE) picks.push({ f, market, outcome, chance });
    }
  }
  // One per match, and at most 2 of the same kind of pick, so the day isn't five copies of "over 0.5".
  const kinds = new Map<string, number>();
  const used = new Set<string>();
  const chosen = picks.sort((a, b) => b.chance - a.chance).filter((x) => {
    const k = `${x.market}:${x.outcome}`, match = `${x.f.home} v ${x.f.away}`;
    if (used.has(match) || (kinds.get(k) ?? 0) >= 2) return false;
    used.add(match);
    kinds.set(k, (kinds.get(k) ?? 0) + 1);
    return true;
  }).slice(0, TIPS_PER_DAY);
  for (const c of chosen) {
    await create("half_tips", `ht${c.f.$id}`.slice(0, 80), {
      day, fixture_id: c.f.$id, match: `${c.f.home} v ${c.f.away}`, league: c.f.league, starts_at: c.f.starts_at, market: c.market, outcome: c.outcome,
      label: pickLabel(c.market, c.outcome, c.f.home, c.f.away, "Football"), chance: Math.round(c.chance * 1000), result: "pending", ht: null, created_at: nowIso(),
    }).catch(() => {});
  }
  return chosen.length;
}

/** Grade from the fixture's half-time score once it's settled (void if the match was called off or settled without one). */
export async function gradeHalfTips(now = Date.now()): Promise<number> {
  const pending = (await listAll<HalfTipRow>("half_tips", [Q.equal("result", "pending"), Q.limit(500)])).filter((t) => Date.parse(t.starts_at) < now - 60 * 60_000);
  if (!pending.length) return 0;
  const fx = await getMany<FixtureRow & { ht_home: number | null; ht_away: number | null }>("fixtures", pending.map((t) => t.fixture_id));
  let graded = 0;
  for (const t of pending) {
    const f = fx.get(t.fixture_id);
    if (f?.status === "void") await update("half_tips", t.$id, { result: "void" });
    else if (f?.status === "settled" && f.ht_home != null && f.ht_away != null && f.home_score != null && f.away_score != null) {
      const r = resolveOutcome(t.market, t.outcome, f.home_score, f.away_score, { home: f.ht_home, away: f.ht_away });
      await update("half_tips", t.$id, { result: r, ht: `${f.ht_home}–${f.ht_away}` });
      graded++;
    } else if (f?.status === "settled") {
      // Settled without a half-time score (the source gave only the final score, e.g. Europa / Conference League): it can never
      // be graded, so it's voided now rather than left waiting.
      await update("half_tips", t.$id, { result: "void" });
    } else if (now - Date.parse(t.starts_at) > 4 * 86_400_000) await update("half_tips", t.$id, { result: "void" });
  }
  return graded;
}

const view = (t: HalfTipRow & { $id: string }): HalfTip => ({ id: t.$id, match: t.match, league: t.league, startsAt: t.starts_at, label: t.label, chance: t.chance / 1000, result: t.result, ht: t.ht });

/** Today's first-half tips (kick-off order) and the graded record over `days` days. */
export async function halfTips(now = Date.now(), days = 30): Promise<{ today: HalfTip[]; recent: HalfTip[]; won: number; lost: number }> {
  const [today, graded] = await Promise.all([
    listAll<HalfTipRow>("half_tips", [Q.equal("day", lagosDay(now)), Q.limit(20)]),
    listAll<HalfTipRow>("half_tips", [Q.equal("result", ["won", "lost"]), Q.gt("starts_at", new Date(now - days * 86_400_000).toISOString()), Q.limit(1000)]),
  ]);
  const rec = graded.map(view).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return { today: today.map(view).sort((a, b) => a.startsAt.localeCompare(b.startsAt)), recent: rec.slice(0, 10), won: rec.filter((t) => t.result === "won").length, lost: rec.filter((t) => t.result === "lost").length };
}
