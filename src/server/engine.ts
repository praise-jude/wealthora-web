/**
 * Wealthora prediction engine: our own team-strength model (lib/ratings.ts) blended with the bookmakers' prices.
 *
 *  - History: 4 seasons of results per league from football-data.org (free key), stored in match_history. Filled a few seasons
 *    per run (their limit is 10 calls a minute), then each league's current season is refreshed once a day.
 *  - Prediction: for a fixture with prices, the market's expected goals (margin removed by Shin's method) and the model's are
 *    blended, and every market's chances come from the blend. The model's share and whether value picks are published are SET
 *    BY THE EVIDENCE (tuneEngine): tested on 3,353 matches with real odds (Oct 2026), the results-only model was less accurate
 *    than the bookmakers and its value picks lost money in every league, so both start at zero / off. Each week the tuner
 *    re-checks on the live record and only gives the model weight, or switches value picks on, when it has earned it.
 *  - Value candidates: where the model's chance times the price is at least VALUE_EDGE above 1. Always recorded and graded
 *    (so the tuner can judge them); shown to members and API customers only while the tuner says they pay.
 *  - Record: each upcoming fixture's prediction is stored (engine_preds) until kick-off and graded on the result, so the
 *    accuracy of the market, the model and the blend, and the profit of value picks, are measured on real matches.
 *
 * Predictions, never guarantees. Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, forget, get, getMany, listAll, nowIso, Q, tableName, ttl, update } from "./appwrite.ts";
import { isDemoFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { fdSeason, FREE_LEAGUES, historyEnabled, PAID_NAMES, sameTeam } from "./freefeed.ts";
import { XG_LEAGUES, matchXg, xgPause, xgSeason } from "./xgfeed.ts";
import { sql } from "./sql.ts";
import { fitGoals } from "../lib/builder.ts";
import { backtest, blendGoals, fitLeague, marketChances, score1x2, expectedGoals, restDays, teamConfidence, calibrate, type LeagueModel, type PastMatch } from "../lib/ratings.ts";
import { XG_MIN_MATCHES, blendModels, fitXgLeague, xgGoals, xgHistory } from "./xgmodel.ts";

export const VALUE_EDGE = 0.05;
/**
 * What the evidence allows: the model's share of the blend, whether value picks are published, and the xG model's share of our own
 * forecast. `xgWeight` starts at 0 like the rest: the xG model is a second opinion, not a replacement, and it only earns a share
 * where the graded record shows it beats the goals model (see tuneEngine).
 */
export type Tuning = {
  weight: number; value: boolean; xgWeight: number; matches: number; picks: number; roi: number | null; at: string | null; note: string;
  /**
   * Live calibration test (owner's request, 18 Oct 2026): the published win/draw/loss chances are sharpened, p^k renormalised.
   * k is fitted weekly on the graded record and shrunk toward 1 by the evidence (n / (n + 300)), so it starts gentle; calSince is
   * when the test began, so the report can compare published vs bookmaker chances on matches since then. 1 = off.
   */
  calK?: number; calSince?: string | null;
};
const NO_TUNING: Tuning = { weight: 0, value: false, xgWeight: 0, matches: 0, picks: 0, roi: null, at: null, note: "Not enough graded matches yet: published chances follow the bookmakers." };
/** The tuner's view (engineTune), unless an admin set value picks or the model's share by hand (Admin → Developer API). */
export const engineTuning = (): Promise<Tuning> =>
  ttl("engine:tuning", 2 * 60_000, async () => {
    const [r, modes] = await Promise.all([get<{ value: string }>("settings", "engineTune").catch(() => null), engineModes()]);
    let t = NO_TUNING;
    try {
      t = r ? { ...NO_TUNING, ...(JSON.parse(r.value) as Partial<Tuning>) } : NO_TUNING;
    } catch {}
    return { ...t, ...(modes.value !== "auto" ? { value: modes.value === "on" } : {}), ...(modes.weight !== "auto" ? { weight: Number(modes.weight) / 100 } : {}) };
  });

/** Admin overrides: value picks auto | on | off, model share auto | 0 | 10 | … | 40 (percent). */
export async function engineModes(): Promise<{ value: string; weight: string }> {
  const [v, w] = await Promise.all([get<{ value: string }>("settings", "engineValueMode").catch(() => null), get<{ value: string }>("settings", "engineWeightMode").catch(() => null)]);
  // Until an admin chooses, both follow the graded record (Auto): the model's share only where it beats the bookmakers, and value
  // picks only once 200+ graded picks have returned over +3% (they were losing at -7.9% over 38 picks on 2026-10-15).
  return { value: v?.value ?? "auto", weight: w?.value ?? "auto" };
}
export async function setEngineModes(value: string, weight: string) {
  for (const [k, v] of [["engineValueMode", value], ["engineWeightMode", weight]] as const) {
    if (await get("settings", k)) await update("settings", k, { value: v, updated_at: nowIso() });
    else await create("settings", k, { value: v, updated_by: null, updated_at: nowIso() });
  }
  forget("engine:tuning");
}
/** Leagues the model covers (cups like the Champions League mix leagues, so they use the market alone). */
export const MODEL_LEAGUES = FREE_LEAGUES.filter((l) => l.fd !== "CL");
const DAY = 86_400_000;
const seasonOf = (t: number) => { const d = new Date(t); return d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; };
/** Leagues whose season is the calendar year (football-data.org numbers them by that year): Brazil. */
const CALENDAR_SEASON = new Set(["BSA"]);
const seasonFor = (code: string, t: number) => (CALENDAR_SEASON.has(code) ? new Date(t).getUTCFullYear() : seasonOf(t));

// ---------- history ----------
type SyncState = { done: string[]; refreshed: Record<string, string>; error: string | null; at: string | null; xgDone?: string[]; xgAt?: string | null };
async function syncState(): Promise<SyncState> {
  const r = await get<{ value: string }>("settings", "engineSync");
  try {
    return { done: [], refreshed: {}, error: null, at: null, ...(r ? (JSON.parse(r.value) as SyncState) : {}) };
  } catch {
    return { done: [], refreshed: {}, error: null, at: null };
  }
}
async function saveSync(s: SyncState) {
  const value = JSON.stringify(s);
  if (await get("settings", "engineSync")) await update("settings", "engineSync", { value, updated_at: nowIso() });
  else await create("settings", "engineSync", { value, updated_by: null, updated_at: nowIso() });
}

async function storeSeason(code: string, season: number): Promise<number> {
  const ms = (await fdSeason(code, season)).filter((m) => m.status === "FINISHED" && m.score.fullTime.home != null && m.score.fullTime.away != null);
  for (let i = 0; i < ms.length; i += 200) {
    const part = ms.slice(i, i + 200);
    const vals: unknown[] = [];
    const rows = part.map((m, j) => {
      vals.push(`fd${m.id}`, code, season, m.homeTeam.name, m.awayTeam.name, m.score.fullTime.home, m.score.fullTime.away, m.utcDate);
      const b = j * 8;
      return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8})`;
    });
    await sql(
      `INSERT INTO ${tableName("match_history")} (id, comp, season, home, away, hg, ag, at) VALUES ${rows.join(", ")}
       ON CONFLICT (id) DO UPDATE SET hg = EXCLUDED.hg, ag = EXCLUDED.ag, at = EXCLUDED.at`,
      vals,
    );
  }
  return ms.length;
}

/**
 * Closing-line value (CLV): for every stored pick, remember the price when we first recorded it and the price just before kick-off.
 *
 * This is the industry's standard test of whether a model has a real edge, and it matters here more than profit does: a hit rate or
 * a return over a few hundred bets is mostly luck, whereas consistently picking outcomes the market later shortens is evidence of
 * information the market didn't have. It works on a far smaller sample, which is exactly what we need.
 *
 * CLV of +2% means the price we took was 2% better than the closing price — on average, that is a real edge. It says nothing about
 * whether any one bet wins, and we never show it as a promise.
 */
export async function trackClosingOdds(now = Date.now()): Promise<number> {
  // Matches kicking off within the next 20 minutes, still open: this is our last look before the market closes.
  const closing = await listAll<FixtureRow>("fixtures", [
    Q.equal("status", "open"), Q.gt("starts_at", new Date(now).toISOString()), Q.lt("starts_at", new Date(now + 20 * 60_000).toISOString()), Q.limit(400),
  ]);
  if (!closing.length) return 0;
  const preds = await getMany<{ open_odds: number | null; closed_at: string | null }>("engine_preds", closing.map((f) => f.$id));
  let n = 0;
  for (const f of closing) {
    const p = preds.get(f.$id);
    // Only once per match: the first close we record is the closing line.
    if (!p || p.closed_at) continue;
    const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id), Q.limit(500)]);
    const prices: Record<string, number> = {};
    for (const s of sels) if (s.status === "open" && s.odds > 100) prices[`${s.market}:${s.outcome}`] = s.odds;
    const close = closingOdds(prices);
    if (close == null) continue;
    await update("engine_preds", f.$id, { close_odds: close, closed_at: nowIso() });
    n++;
  }
  return n;
}

/** The price (x100) of the outcome a pick is about, from a match's prices. */
const closingOdds = (prices: Record<string, number>): number | null => {
  for (const k of ["1x2:home", "1x2:draw", "1x2:away", "ou25:over", "ou25:under"]) if (prices[k]) return prices[k]!;
  return null;
};

export type ClvReport = {
  picks: number;
  /** Average (close − open) / open: positive means we beat the closing line. */
  clv: number | null;
  /** How many picks beat the closing line. */
  beat: number;
  /** What those same picks actually returned, for comparison. */
  profitUnits: number;
  roi: number | null;
};

/**
 * Closing-line value over the last `days` days, against what those same picks actually returned. A positive CLV with a poor return
 * means variance, not a broken model; a negative CLV means we are picking outcomes the market later shortens, which is the opposite
 * of an edge.
 */
export async function engineClv(days = 90, now = Date.now()): Promise<ClvReport> {
  const rows = (
    await listAll<PredRow & { open_odds: number | null; close_odds: number | null }>("engine_preds", [
      Q.gt("starts_at", new Date(now - days * DAY).toISOString()), Q.isNotNull("close_odds"), Q.limit(20_000),
    ])
  ).filter((r) => r.value && r.open_odds && r.close_odds && r.result && r.result !== "void");
  let sum = 0, beat = 0, profit = 0;
  for (const r of rows) {
    const open = r.open_odds! / 100, close = r.close_odds! / 100;
    sum += (close - open) / open;
    // A shorter closing price (close < open) means the market moved towards us after we picked.
    if (close < open) beat++;
    const won = r.value === "over" ? (r.hg ?? 0) + (r.ag ?? 0) > 2 : r.value === "under" ? (r.hg ?? 0) + (r.ag ?? 0) < 3 : r.value === r.result;
    profit += won ? open - 1 : -1;
  }
  return { picks: rows.length, clv: rows.length ? sum / rows.length : null, beat, profitUnits: profit, roi: rows.length ? profit / rows.length : null };
}

/**
 * Fill and refresh the xG for the history we already have: one understat call per league-season, matched to our stored matches by
 * name and date. Runs at most `maxLeagues` leagues per run and pauses between calls, so a sweep takes several runs rather than
 * hammering a free site. Matches it can't match are simply left without xG and stay in the goals-only model.
 */
export async function syncXgHistory(now = Date.now(), maxLeagues = 1): Promise<string> {
  const codes = MODEL_LEAGUES.map((l) => l.fd).filter((c) => XG_LEAGUES[c]);
  if (!codes.length) return "no league with xG available";
  const st = await syncState();
  const cur = seasonOf(now);
  // Oldest season first (so the backfill fills from the bottom), and only leagues not already swept for that season.
  const jobs: [string, number][] = [];
  for (const s of [cur - 3, cur - 2, cur - 1, cur])
    for (const code of codes) if (!(st.xgDone ?? []).includes(`${code}:${s}`)) jobs.push([code, s]);
  let updated = 0, calls = 0;
  st.error = null;
  for (const [code, season] of jobs) {
    if (calls >= maxLeagues) break;
    calls++;
    const slug = XG_LEAGUES[code]!;
    const rows = await xgSeason(slug, season);
    if (!rows.length) {
      // A failure, or a season understat hasn't got: remember we tried, so we don't retry it every single run.
      st.xgDone = [...(st.xgDone ?? []), `${code}:${season}`];
      continue;
    }
    const ours = await sql<{ id: string; home: string; away: string; at: string | Date; xgh: number | null; xga: number | null }>(
      `SELECT id, home, away, at, xgh, xga FROM ${tableName("match_history")} WHERE comp = $1 AND season = $2`,
      [code, season],
    );
    for (let i = 0; i < ours.rows.length; i += 200) {
      const part = ours.rows.slice(i, i + 200).filter((m) => m.xgh == null || m.xga == null);
      if (!part.length) continue;
      const vals: unknown[] = [];
      const set = part
        .map((m) => {
          const xg = matchXg({ home: m.home, away: m.away, at: new Date(m.at).getTime() }, rows);
          if (!xg) return null;
          vals.push(Math.round(xg.xgHome * 1000), Math.round(xg.xgAway * 1000), m.id);
          return `($${vals.length - 2}::int, $${vals.length - 1}::int, $${vals.length}::text)`;
        })
        .filter(Boolean);
      if (!set.length) continue;
      // One statement for the batch: xG in thousandths, so it stays an integer column.
      await sql(
        `UPDATE ${tableName("match_history")} AS h SET xgh = u.xgh, xga = u.xga
           FROM (VALUES ${set.join(", ")}) AS u(xgh, xga, id) WHERE h.id = u.id`,
        vals,
      );
      updated += set.length;
    }
    st.xgDone = [...(st.xgDone ?? []), `${code}:${season}`];
    if (jobs.findIndex(([c, s]) => c === code && s === season) < jobs.length - 1) await xgPause();
  }
  st.xgAt = new Date(now).toISOString();
  await saveSync(st);
  forget(`engine:model:`); // drop cached fits so the next prediction uses the new xG
  return calls ? `${updated} matches given xG (${calls} league${calls === 1 ? "" : "s"} fetched)` : "xG up to date";
}

/** How much of the history has xG, per league (for Admin). */
export async function xgCoverage(): Promise<{ leagues: { name: string; withXg: number; total: number }[]; at: string | null }> {
  const rows = await sql<{ comp: string; withxg: number; total: number }>(
    `SELECT comp, COUNT(xgh)::int AS withxg, COUNT(*)::int AS total FROM ${tableName("match_history")} GROUP BY comp`,
  ).catch(() => ({ rows: [] }));
  const st = await syncState();
  return {
    leagues: MODEL_LEAGUES.map((l) => {
      const r = rows.rows.find((x) => x.comp === l.fd);
      return { name: l.name, withXg: r?.withxg ?? 0, total: r?.total ?? 0 };
    }),
    at: st.xgAt ?? null,
  };
}

/** Fill and refresh the match history: at most `maxCalls` football-data calls per run. Returns a short note. */
export async function syncHistory(now = Date.now(), maxCalls = 3): Promise<string> {
  if (!historyEnabled()) return "football-data.org key not set";
  const st = await syncState();
  const today = new Date(now).toISOString().slice(0, 10);
  const jobs: [string, number][] = [];
  for (const l of MODEL_LEAGUES) { const cur = seasonFor(l.fd, now); for (const s of [cur - 3, cur - 2, cur - 1]) if (!st.done.includes(`${l.fd}:${s}`)) jobs.push([l.fd, s]); }
  for (const l of MODEL_LEAGUES) if (st.refreshed[l.fd] !== today) jobs.push([l.fd, seasonFor(l.fd, now)]);
  let calls = 0, stored = 0;
  st.error = null;
  for (const [code, season] of jobs) {
    if (calls >= maxCalls) break;
    calls++;
    try {
      stored += await storeSeason(code, season);
      if (season === seasonFor(code, now)) st.refreshed[code] = today;
      else st.done.push(`${code}:${season}`);
    } catch (e) {
      st.error = e instanceof Error ? e.message : String(e);
      break;
    }
  }
  st.at = new Date(now).toISOString();
  await saveSync(st);
  return calls ? `${stored} results stored (${calls} call${calls === 1 ? "" : "s"})` : "up to date";
}

// ---------- the model ----------
async function history(code: string, since: number): Promise<PastMatch[]> {
  const r = await sql<{ home: string; away: string; hg: number; ag: number; at: string | Date }>(
    `SELECT home, away, hg, ag, at FROM ${tableName("match_history")} WHERE comp = $1 AND at > $2`,
    [code, new Date(since).toISOString()],
  );
  return r.rows.map((m) => ({ home: m.home, away: m.away, hg: Number(m.hg), ag: Number(m.ag), at: new Date(m.at).getTime() }));
}

/** A league's fitted model (refitted at most every 30 minutes). */
export const leagueModel = (code: string, now = Date.now()): Promise<LeagueModel | null> =>
  ttl(`engine:model:${code}`, 30 * 60_000, async () => fitLeague(await history(code, now - 3 * 365 * DAY), now));

/**
 * The xG twin of a league's model: the same fitting, on expected goals instead of scores (see xgmodel.ts). Separate cache key, so
 * the two are fitted and refreshed independently. Null where the league has too little xG history, which is the normal state until
 * the xG backfill has run.
 */
export const xgLeagueModel = (code: string, now = Date.now()): Promise<LeagueModel | null> =>
  ttl(`engine:xgmodel:${code}`, 30 * 60_000, async () => {
    const r = await sql<{ home: string; away: string; hg: number; ag: number; xgh: number | null; xga: number | null; at: string | Date }>(
      `SELECT home, away, hg, ag, xgh, xga, at FROM ${tableName("match_history")} WHERE comp = $1 AND at > $2 AND xgh IS NOT NULL AND xga IS NOT NULL`,
      [code, new Date(now - 3 * 365 * DAY).toISOString()],
    );
    return fitXgLeague(xgHistory(r.rows), now);
  });

/** The football-data competition code for a league name shown in our fixtures (or null where the model doesn't cover it). */
export const leagueCode = (league: string) => MODEL_LEAGUES.find((l) => l.name === league || PAID_NAMES[l.fd]?.includes(league))?.fd ?? null;
const codeOf = leagueCode;

/** Our name for a team in the model: the one clear best match by name (the feeds spell teams differently). */
export function teamIn(model: LeagueModel, name: string): string | null {
  const c = [...model.teams.keys()].map((t) => ({ t, s: sameTeam(name, t) })).filter((x) => x.s >= 0.5).sort((a, b) => b.s - a.s);
  return c.length && (c.length === 1 || c[0]!.s > c[1]!.s) ? c[0]!.t : null;
}

/** The model's expected goals for a fixture, or null when the league or a team isn't covered. */
export async function modelGoals(league: string, home: string, away: string, kickoff?: number): Promise<{ lh: number; la: number } | null> {
  const code = codeOf(league);
  if (!code) return null;
  const m = await leagueModel(code).catch(() => null);
  if (!m) return null;
  const h = teamIn(m, home), a = teamIn(m, away);
  if (!h || !a || h === a) return null;
  // Rest days come from the model's last-played dates, so a side on a short turnaround is marked as tired.
  const rest = kickoff ? restDays(m, h, a, kickoff) : null;
  const goals = expectedGoals(m, h, a, rest);
  // Blend in the xG model where it has earned a share: the same evidence-gated pattern as the market blend.
  const xgWeight = (await engineTuning()).xgWeight;
  if (!xgWeight) return goals;
  const xm = await xgLeagueModel(code).catch(() => null);
  const xg = xm ? xgGoals(xm, home, away, teamIn) : null;
  return blendModels(goals, xg, xgWeight) ?? goals;
}

/** How much we trust the model's ratings for a fixture (0–1), and each side's rest days. For the confidence badge. */
export async function modelConfidence(league: string, home: string, away: string, kickoff: number): Promise<{ confidence: number; rest: { home: number | null; away: number | null }; games: number } | null> {
  const code = codeOf(league);
  if (!code) return null;
  const m = await leagueModel(code).catch(() => null);
  if (!m) return null;
  const h = teamIn(m, home), a = teamIn(m, away);
  if (!h || !a || h === a) return null;
  const hr = m.teams.get(h)!, ar = m.teams.get(a)!;
  return { confidence: teamConfidence(m, h, a), rest: restDays(m, h, a, kickoff), games: Math.min(hr.games, ar.games) };
}

export type EnginePrediction = {
  market: ReturnType<typeof marketChances> | null; model: ReturnType<typeof marketChances> | null; blend: ReturnType<typeof marketChances>;
  goals: { lh: number; la: number };
  /** The value pick to show (only while the tuner has switched value picks on). */
  value: { pick: "home" | "draw" | "away" | "over" | "under"; odds: number; edge: number } | null;
  /** The model's value candidate, always (recorded and graded so the tuner can judge them). */
  candidate: { pick: "home" | "draw" | "away" | "over" | "under"; odds: number; edge: number } | null;
};

/** The full prediction from a fixture's prices (x100) and the model. Null without a result-market price. */
export function predict(prices: Record<string, number>, model: { lh: number; la: number } | null, tuning: Pick<Tuning, "weight" | "value" | "calK"> = NO_TUNING): EnginePrediction | null {
  const h = prices["1x2:home"], d = prices["1x2:draw"], a = prices["1x2:away"];
  if (!h || !d || !a) return null;
  const ou = prices["ou25:over"] && prices["ou25:under"] ? { over: prices["ou25:over"]!, under: prices["ou25:under"]! } : null;
  const mg = fitGoals({ home: h, draw: d, away: a }, ou);
  const market = marketChances({ lh: mg.lh, la: mg.la });
  const goals = model && tuning.weight > 0 ? blendGoals({ lh: mg.lh, la: mg.la }, model, tuning.weight) : { lh: mg.lh, la: mg.la };
  const raw = marketChances(goals);
  // Calibration test: sharpen the result chances by k (1 = unchanged); totals are left as they are.
  const k = tuning.calK ?? 1;
  const sharp = k === 1 ? null : (() => {
    const q = [raw.home ** k, raw.draw ** k, raw.away ** k];
    const s = q[0]! + q[1]! + q[2]!;
    return { home: q[0]! / s, draw: q[1]! / s, away: q[2]! / s };
  })();
  const blend = sharp ? { ...raw, ...sharp } : raw;
  const mo = model ? marketChances(model) : null;
  // The model's value candidate: its own chance times the price at least VALUE_EDGE above 1 (the best one if several).
  let candidate: EnginePrediction["candidate"] = null;
  if (mo) {
    const cands: [NonNullable<EnginePrediction["candidate"]>, number][] = [
      [{ pick: "home", odds: h, edge: 0 }, mo.home], [{ pick: "draw", odds: d, edge: 0 }, mo.draw], [{ pick: "away", odds: a, edge: 0 }, mo.away],
      ...(ou ? ([[{ pick: "over", odds: ou.over, edge: 0 }, mo.over25], [{ pick: "under", odds: ou.under, edge: 0 }, 1 - mo.over25]] as [NonNullable<EnginePrediction["candidate"]>, number][]) : []),
    ];
    for (const [v, p] of cands) {
      const edge = (p * v.odds) / 100 - 1;
      if (edge >= VALUE_EDGE && (!candidate || edge > candidate.edge)) candidate = { ...v, edge };
    }
  }
  return { market, model: mo, blend, goals, value: tuning.value ? candidate : null, candidate };
}

/** Prediction for one fixture from the database (prices + model). */
export async function predictFixture(f: { $id: string; league: string; home: string; away: string }): Promise<EnginePrediction | null> {
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id), Q.limit(500)]);
  const prices: Record<string, number> = {};
  for (const s of sels) if (s.status === "open" && s.odds > 100) prices[`${s.market}:${s.outcome}`] = s.odds;
  return predict(prices, await modelGoals(f.league, f.home, f.away), await engineTuning());
}

// ---------- record ----------
const pm = (x: number) => Math.round(x * 1000);

/** Store the prediction of every football fixture kicking off in the next 48 hours (kept up to date until kick-off). */
export async function logPredictions(now = Date.now()): Promise<number> {
  const fx = (await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now).toISOString()), Q.lt("starts_at", new Date(now + 2 * DAY).toISOString()), Q.limit(400)]))
    .filter((f) => f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check");
  if (!fx.length) return 0;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fx.map((f) => f.$id)), Q.limit(20_000)]);
  const prices = new Map<string, Record<string, number>>();
  for (const s of sels) if (s.status === "open" && s.odds > 100) (prices.get(s.fixture_id) ?? prices.set(s.fixture_id, {}).get(s.fixture_id)!)[`${s.market}:${s.outcome}`] = s.odds;
  const have = await getMany<{ updated_at: string }>("engine_preds", fx.map((f) => f.$id));
  const tuning = await engineTuning();
  let n = 0;
  for (const f of fx) {
    const pr = prices.get(f.$id) ?? {};
    const p = predict(pr, await modelGoals(f.league, f.home, f.away), tuning);
    if (!p) continue;
    const row = {
      league: f.league, home: f.home, away: f.away, starts_at: f.starts_at,
      m_home: pm(p.market!.home), m_draw: pm(p.market!.draw), m_away: pm(p.market!.away), m_over: pm(p.market!.over25),
      mo_home: p.model ? pm(p.model.home) : null, mo_draw: p.model ? pm(p.model.draw) : null, mo_away: p.model ? pm(p.model.away) : null, mo_over: p.model ? pm(p.model.over25) : null,
      b_home: pm(p.blend.home), b_draw: pm(p.blend.draw), b_away: pm(p.blend.away), b_over: pm(p.blend.over25),
      odds_home: pr["1x2:home"] ?? null, odds_draw: pr["1x2:draw"] ?? null, odds_away: pr["1x2:away"] ?? null, odds_over: pr["ou25:over"] ?? null, odds_under: pr["ou25:under"] ?? null,
      value: p.candidate?.pick ?? null, value_odds: p.candidate?.odds ?? null, value_edge: p.candidate ? pm(p.candidate.edge) : null, updated_at: nowIso(),
      // The price we took, recorded once: the baseline for closing-line value (see engineClv). Only set when the row is first
      // created, so a later odds change never rewrites history.
      ...(have.has(f.$id) ? {} : { open_odds: p.candidate?.odds ?? closingOdds(pr), open_at: nowIso() }),
    };
    if (have.has(f.$id)) await update("engine_preds", f.$id, row);
    else await create("engine_preds", f.$id, { ...row, result: null, hg: null, ag: null, graded_at: null }).catch(() => {});
    n++;
  }
  return n;
}

/** Grade stored predictions whose match has a result (cancelled matches are marked void). */
export async function gradePredictions(now = Date.now()): Promise<number> {
  const open = await listAll<{ starts_at: string }>("engine_preds", [Q.isNull("result"), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(500)]);
  if (!open.length) return 0;
  const fx = await getMany<FixtureRow>("fixtures", open.map((p) => p.$id));
  let n = 0;
  for (const p of open) {
    const f = fx.get(p.$id);
    if (!f || f.status === "void") await update("engine_preds", p.$id, { result: "void", graded_at: nowIso() });
    else if (f.status === "settled" && f.home_score != null && f.away_score != null)
      await update("engine_preds", p.$id, { result: f.home_score > f.away_score ? "home" : f.home_score === f.away_score ? "draw" : "away", hg: f.home_score, ag: f.away_score, graded_at: nowIso() });
    else continue;
    n++;
  }
  return n;
}

type PredRow = {
  league: string; home: string; away: string; starts_at: string; m_home: number; m_draw: number; m_away: number; mo_home: number | null; mo_draw: number | null; mo_away: number | null;
  b_home: number; b_draw: number; b_away: number; m_over: number | null; mo_over: number | null; b_over: number | null; odds_home: number | null; odds_draw: number | null; odds_away: number | null;
  odds_over: number | null; odds_under: number | null; value: string | null; value_odds: number | null; value_edge: number | null; result: string | null; hg: number | null; ag: number | null;
};

/** Live accuracy over the last `days` days: bookmakers vs model vs blend, and flat-stake profit of the value picks. */
export async function engineRecord(days = 90, now = Date.now()) {
  const rows = (await listAll<PredRow>("engine_preds", [Q.gt("starts_at", new Date(now - days * DAY).toISOString()), Q.limit(10_000)])).filter((r) => r.result && r.result !== "void");
  const acc = () => ({ n: 0, logLoss: 0, brier: 0, hits: 0 });
  const market = acc(), model = acc(), blend = acc();
  const add = (a: ReturnType<typeof acc>, p: { home: number; draw: number; away: number }, r: "home" | "draw" | "away") => {
    const s = score1x2(p, r);
    a.n++; a.logLoss += s.logLoss; a.brier += s.brier; a.hits += Number(s.hit);
  };
  let vPicks = 0, vWon = 0, vProfit = 0;
  // Per-market grading and calibration of what we publish (the blend), plus a per-league result record.
  const perMarket: Record<string, { n: number; won: number; logLoss: number; brier: number; pairs: { p: number; won: boolean }[] }> = {};
  const perLeague: Record<string, { n: number; hits: number; logLoss: number }> = {};
  const grade = (key: string, p: number | null, won: boolean) => {
    if (p == null || p <= 0 || p >= 1) return;
    const g = (perMarket[key] ??= { n: 0, won: 0, logLoss: 0, brier: 0, pairs: [] });
    g.n++; g.pairs.push({ p, won }); if (won) g.won++;
    g.logLoss += -Math.log(Math.max(1e-6, won ? p : 1 - p));
    g.brier += (p - Number(won)) ** 2;
  };
  for (const r of rows) {
    const res = r.result as "home" | "draw" | "away";
    const tri = (h: number, d: number, a: number) => { const t = h + d + a; return { home: h / t, draw: d / t, away: a / t }; };
    add(market, tri(r.m_home, r.m_draw, r.m_away), res);
    add(blend, tri(r.b_home, r.b_draw, r.b_away), res);
    if (r.mo_home != null && r.mo_draw != null && r.mo_away != null) add(model, tri(r.mo_home, r.mo_draw, r.mo_away), res);
    const bt = tri(r.b_home, r.b_draw, r.b_away);
    grade("1x2:home", bt.home, res === "home");
    grade("1x2:draw", bt.draw, res === "draw");
    grade("1x2:away", bt.away, res === "away");
    if (r.b_over != null) grade("ou25:over", r.b_over / 1000, r.hg != null && r.ag != null ? r.hg + r.ag > 2 : false);
    const lg = (perLeague[r.league] ??= { n: 0, hits: 0, logLoss: 0 });
    lg.n++; lg.hits += Number(bt[res] === Math.max(bt.home, bt.draw, bt.away));
    lg.logLoss += -Math.log(Math.max(1e-6, bt[res]));
    if (r.value && r.value_odds && r.hg != null && r.ag != null) {
      const won = r.value === "over" ? r.hg + r.ag > 2 : r.value === "under" ? r.hg + r.ag < 3 : r.value === res;
      vPicks++; if (won) vWon++;
      vProfit += won ? r.value_odds / 100 - 1 : -1;
    }
  }
  const out = (a: ReturnType<typeof acc>) => (a.n ? { matches: a.n, logLoss: a.logLoss / a.n, brier: a.brier / a.n, hitRate: a.hits / a.n } : null);
  const markets = Object.entries(perMarket)
    .map(([key, g]) => ({ key, matches: g.n, hitRate: g.n ? g.won / g.n : null, logLoss: g.n ? g.logLoss / g.n : null, brier: g.n ? g.brier / g.n : null, calibration: calibrate(g.pairs) }))
    .sort((a, b) => b.matches - a.matches);
  // Calibration of the published result chances overall (the three outcomes pooled as separate binary calls).
  const pooled = markets.filter((m) => m.key.startsWith("1x2:")).flatMap((m) => perMarket[m.key]?.pairs ?? []);
  return {
    days, matches: rows.length, market: out(market), model: out(model), blend: out(blend),
    value: { picks: vPicks, won: vWon, profitUnits: vProfit, roi: vPicks ? vProfit / vPicks : null },
    markets,
    calibration: calibrate(pooled),
    leagues: Object.entries(perLeague)
      .map(([name, g]) => ({ name, matches: g.n, hitRate: g.n ? g.hits / g.n : null, logLoss: g.n ? g.logLoss / g.n : null }))
      .filter((l) => l.matches >= 20)
      .sort((a, b) => b.matches - a.matches),
  };
}

/**
 * Weekly check of what the evidence allows (needs 300+ graded matches): the model's share of the blend is the one with the lowest
 * log loss on the live record (0 unless it beats the bookmakers alone by a clear margin), and value picks are published only
 * while 200+ graded candidates have returned over +3% at the prices we recorded.
 */
export async function tuneEngine(now = Date.now(), force = false): Promise<Tuning> {
  const saved = await get<{ value: string; updated_at: string }>("settings", "engineTune").catch(() => null);
  // Weekly, and straight away once after the calibration test was added (a saved tuning without calK).
  if (!force && saved && now - Date.parse(saved.updated_at) < 7 * DAY && saved.value.includes("calK")) return engineTuning();
  const rows = (await listAll<PredRow>("engine_preds", [Q.gt("starts_at", new Date(now - 180 * DAY).toISOString()), Q.limit(20_000)])).filter((r) => r.result && r.result !== "void");
  const withModel = rows.filter((r) => r.mo_home != null && r.mo_draw != null && r.mo_away != null);
  let weight = 0, best = Infinity, base = Infinity;
  if (withModel.length >= 300) {
    for (const w of [0, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4]) {
      let ll = 0;
      for (const r of withModel) {
        const q = { home: r.m_home ** (1 - w) * r.mo_home! ** w, draw: r.m_draw ** (1 - w) * r.mo_draw! ** w, away: r.m_away ** (1 - w) * r.mo_away! ** w };
        const s = q.home + q.draw + q.away;
        ll += -Math.log(Math.max(1e-6, q[r.result as "home" | "draw" | "away"] / s));
      }
      ll /= withModel.length;
      if (w === 0) base = ll;
      if (ll < best) { best = ll; weight = w; }
    }
    if (base - best < 0.002) weight = 0;
  }
  const rec = await engineRecord(180, now);
  const value = rec.value.picks >= 200 && (rec.value.roi ?? -1) > 0.03;
  // Does the xG model earn a share of our own forecast? Walk-forward on the stored xG history: fit both models only on matches
  // before each test week, and give the xG model a share only where it is clearly better on matches we already know the answer to.
  // This is a measurement, not a promise: it starts at 0 and needs a clear margin (XG_EDGE) before it moves.
  const xgWeight = await measureXgEdge(now);
  // Calibration test: the curve that fits the graded record best (bookmaker chances, p^k), shrunk toward 1 by how much evidence
  // there is, and kept between 0.9 and 1.3 so a run of luck can't move the chances far.
  let calK = 1;
  if (rows.length >= 100) {
    const llk = (kk: number) => rows.reduce((a, r) => {
      const q = [r.m_home ** kk, r.m_draw ** kk, r.m_away ** kk];
      const i = ["home", "draw", "away"].indexOf(r.result!);
      return a - Math.log(Math.max(1e-6, q[i]! / (q[0]! + q[1]! + q[2]!)));
    }, 0);
    let bestK = 1, bestL = llk(1);
    for (let kk = 0.8; kk <= 1.8001; kk += 0.02) { const l = llk(kk); if (l < bestL) { bestL = l; bestK = kk; } }
    calK = Math.round(Math.min(1.3, Math.max(0.9, 1 + (bestK - 1) * (rows.length / (rows.length + 300)))) * 1000) / 1000;
  }
  const prev = saved ? (JSON.parse(saved.value) as Partial<Tuning>) : null;
  const calSince = calK !== 1 ? (prev?.calSince ?? new Date(now).toISOString()) : null;
  const t: Tuning = {
    calK, calSince,
    weight, value, xgWeight, matches: withModel.length, picks: rec.value.picks, roi: rec.value.roi, at: new Date(now).toISOString(),
    note:
      withModel.length < 300
        ? `${withModel.length} of 300 graded matches needed before the model can earn weight.`
        : weight
          ? `The model improves on the bookmakers: given ${Math.round(weight * 100)}%.`
          : "The bookmakers alone are still more accurate: model weight 0%.",
  };
  const v = JSON.stringify(t);
  if (await get("settings", "engineTune")) await update("settings", "engineTune", { value: v.slice(0, 1000), updated_at: nowIso() });
  else await create("settings", "engineTune", { value: v.slice(0, 1000), updated_by: null, updated_at: nowIso() });
  return t;
}

/** How much better the xG model must be (log loss points) before it earns any share of our own forecast. */
export const XG_EDGE = 0.004;
/** The xG model's share once it clears that bar: a second opinion, never a replacement for the goals model. */
const XG_SHARE = 0.25;

/**
 * Walk-forward test of the xG model against the goals model, per league, on matches we already have results for. Each week is
 * predicted from only the matches before it, so this is the same honesty as the market backtest. Returns the share to give the xG
 * model (0 unless it is clearly better), kept for a day so the weekly tuner doesn't repeat the work.
 */
async function measureXgEdge(now = Date.now(), force = false): Promise<number> {
  const cached = await get<{ value: string; updated_at: string }>("settings", "engineXgEdge").catch(() => null);
  if (!force && cached && now - Date.parse(cached.updated_at) < DAY) {
    try {
      return Math.max(0, Math.min(1, Number((JSON.parse(cached.value) as { weight?: number }).weight ?? 0)));
    } catch {
      return 0;
    }
  }
  const from = Date.UTC(seasonOf(now) - 1, 6, 1);
  let goalsWins = 0, xgWins = 0, tested = 0;
  for (const l of MODEL_LEAGUES) {
    if (!XG_LEAGUES[l.fd]) continue;
    const code = l.fd;
    const all = await history(code, now - 3 * 365 * DAY);
    // Only weeks where we have xG for both sides can judge the xG model at all.
    const withXg = all.filter((m) => Number.isFinite(m.hg) && Number.isFinite(m.ag));
    const hist = await sql<{ home: string; away: string; hg: number; ag: number; xgh: number | null; xga: number | null; at: string | Date }>(
      `SELECT home, away, hg, ag, xgh, xga, at FROM ${tableName("match_history")} WHERE comp = $1 AND at > $2 AND xgh IS NOT NULL AND xga IS NOT NULL`,
      [code, new Date(now - 3 * 365 * DAY).toISOString()],
    );
    const xgPast = xgHistory(hist.rows);
    if (xgPast.length < XG_MIN_MATCHES) continue;
    const test = withXg.filter((m) => m.at >= from);
    let cut = -Infinity;
    let gModel: LeagueModel | null = null;
    let xModel: LeagueModel | null = null;
    for (const m of test) {
      // Refit both weekly, on strictly earlier matches.
      if (m.at - cut > 7 * DAY) {
        cut = m.at - 6 * 3_600_000;
        gModel = fitLeague(withXg, cut);
        xModel = fitXgLeague(xgPast.filter((x) => x.at < cut), cut);
      }
      if (!gModel || !xModel) continue;
      const gh = teamIn(gModel, m.home), ga = teamIn(gModel, m.away);
      const xh = teamIn(xModel, m.home), xa = teamIn(xModel, m.away);
      if (!gh || !ga || gh === ga || !xh || !xa || xh === xa) continue;
      const gc = marketChances(expectedGoals(gModel, gh, ga)!);
      const xc = marketChances(expectedGoals(xModel, xh, xa)!);
      const res = m.hg > m.ag ? "home" : m.hg === m.ag ? "draw" : "away";
      const ll = (p: { home: number; draw: number; away: number }) => -Math.log(Math.max(1e-6, p[res]));
      const g = ll(gc), x = ll(xc);
      if (Math.abs(g - x) > XG_EDGE) {
        tested++;
        if (x < g) xgWins++;
        else goalsWins++;
      }
    }
  }
  // A share only where the xG model is better on a clear majority of the matches that actually separate the two.
  const weight = tested >= 100 && xgWins > goalsWins * 1.25 ? XG_SHARE : 0;
  const value = JSON.stringify({ weight, tested, xgWins, goalsWins });
  if (cached) await update("settings", "engineXgEdge", { value, updated_at: nowIso() });
  else await create("settings", "engineXgEdge", { value, updated_by: null, updated_at: nowIso() });
  return weight;
}

/** What the xG measurement found, for Admin (how it compares with the goals model, match by match). */
export async function xgEdgeReport(): Promise<{ weight: number; tested: number; xgWins: number; goalsWins: number } | null> {
  const r = await get<{ value: string }>("settings", "engineXgEdge").catch(() => null);
  if (!r) return null;
  try {
    const o = JSON.parse(r.value) as { weight?: number; tested?: number; xgWins?: number; goalsWins?: number };
    return { weight: Number(o.weight ?? 0), tested: Number(o.tested ?? 0), xgWins: Number(o.xgWins ?? 0), goalsWins: Number(o.goalsWins ?? 0) };
  } catch {
    return null;
  }
}

/**
 * Matches where our model clearly disagrees with the bookmakers on the result: the biggest gap in chance between the two, soonest
 * first. These are the only places the model could add anything, so they are what an admin should look at — and the only ones where
 * the model's share of the blend can move a published chance much. `minGap` is the smallest gap in percentage points to include.
 */
export async function engineDisagreements(minGap = 8, limit = 20, now = Date.now()) {
  const rows = (await listAll<PredRow>("engine_preds", [Q.gt("starts_at", new Date(now).toISOString()), Q.asc("starts_at"), Q.limit(400)])).filter(
    (r) => r.mo_home != null && r.mo_draw != null && r.mo_away != null,
  );
  return rows
    .map((r) => {
      const tri = (h: number, d: number, a: number) => { const t = h + d + a; return { home: h / t, draw: d / t, away: a / t }; };
      const m = tri(r.m_home, r.m_draw, r.m_away), o = tri(r.mo_home!, r.mo_draw!, r.mo_away!);
      const gap = { home: (o.home - m.home) * 100, draw: (o.draw - m.draw) * 100, away: (o.away - m.away) * 100 };
      const side = (["home", "draw", "away"] as const).reduce((b, k) => (Math.abs(gap[k]) > Math.abs(gap[b]) ? k : b), "home");
      return { id: r.$id, league: r.league, home: r.home, away: r.away, starts_at: r.starts_at, side, gapPoints: gap[side], model: o, market: m };
    })
    .filter((x) => Math.abs(x.gapPoints) >= minGap)
    .sort((a, b) => Math.abs(b.gapPoints) - Math.abs(a.gapPoints))
    .slice(0, limit);
}

/** Upcoming stored predictions (for the API), soonest first. */
export async function upcomingPredictions(now = Date.now(), limit = 200) {
  const rows = await listAll<PredRow>("engine_preds", [Q.gt("starts_at", new Date(now).toISOString()), Q.asc("starts_at"), Q.limit(limit)]);
  return rows.map((r) => ({ id: r.$id, ...r }));
}

// ---------- backtest ----------
export type BacktestSummary = { at: string; matches: number; logLoss: number; baseLogLoss: number; brier: number; baseBrier: number; hitRate: number; baseHitRate: number; leagues: { name: string; matches: number; hitRate: number; logLoss: number; baseLogLoss: number }[] };

// Stored compactly (settings values are at most 500 characters): numbers rounded, leagues as [code, matches, hit, logloss, base].
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
function pack(s: BacktestSummary): string {
  return JSON.stringify({ a: s.at, n: s.matches, l: r4(s.logLoss), bl: r4(s.baseLogLoss), b: r4(s.brier), bb: r4(s.baseBrier), h: r4(s.hitRate), bh: r4(s.baseHitRate),
    g: s.leagues.map((x) => [MODEL_LEAGUES.find((l) => l.name === x.name)?.fd ?? x.name, x.matches, r4(x.hitRate), r4(x.logLoss), r4(x.baseLogLoss)]) });
}
function unpack(v: string): BacktestSummary | null {
  try {
    const o = JSON.parse(v) as { a: string; n: number; l: number; bl: number; b: number; bb: number; h: number; bh: number; g: [string, number, number, number, number][] };
    return { at: o.a, matches: o.n, logLoss: o.l, baseLogLoss: o.bl, brier: o.b, baseBrier: o.bb, hitRate: o.h, baseHitRate: o.bh,
      leagues: o.g.map(([c, n, h, l, bl]) => ({ name: MODEL_LEAGUES.find((x) => x.fd === c)?.name ?? c, matches: n, hitRate: h, logLoss: l, baseLogLoss: bl })) };
  } catch {
    return null;
  }
}

/** Walk-forward backtest of the model on everything since the start of last season (kept for a day). */
export async function engineBacktest(now = Date.now(), force = false): Promise<BacktestSummary | null> {
  const row = await get<{ value: string; updated_at: string }>("settings", "engineBacktest");
  if (row && !force && now - Date.parse(row.updated_at) < DAY) return unpack(row.value);
  const from = Date.UTC(seasonOf(now) - 1, 6, 1);
  const leagues: BacktestSummary["leagues"] = [];
  const t = { n: 0, ll: 0, bll: 0, br: 0, bbr: 0, hit: 0, bhit: 0 };
  for (const l of MODEL_LEAGUES) {
    const r = backtest(await history(l.fd, from - 2 * 365 * DAY), from);
    if (!r.matches) continue;
    leagues.push({ name: l.name, matches: r.matches, hitRate: r.hitRate, logLoss: r.logLoss, baseLogLoss: r.baseLogLoss });
    t.n += r.matches; t.ll += r.logLoss * r.matches; t.bll += r.baseLogLoss * r.matches; t.br += r.brier * r.matches; t.bbr += r.baseBrier * r.matches; t.hit += r.hitRate * r.matches; t.bhit += r.baseHitRate * r.matches;
  }
  if (!t.n) return row ? unpack(row.value) : null;
  const s: BacktestSummary = { at: new Date(now).toISOString(), matches: t.n, logLoss: t.ll / t.n, baseLogLoss: t.bll / t.n, brier: t.br / t.n, baseBrier: t.bbr / t.n, hitRate: t.hit / t.n, baseHitRate: t.bhit / t.n, leagues };
  const value = pack(s);
  if (row) await update("settings", "engineBacktest", { value, updated_at: nowIso() });
  else await create("settings", "engineBacktest", { value, updated_by: null, updated_at: nowIso() });
  return s;
}

/** How much history the engine has, per league (for Admin). */
export async function historyCoverage() {
  const r = await sql<{ comp: string; n: number; last: string | Date }>(`SELECT comp, COUNT(*)::int AS n, MAX(at) AS last FROM ${tableName("match_history")} GROUP BY comp`);
  const st = await syncState();
  return { leagues: MODEL_LEAGUES.map((l) => { const x = r.rows.find((y) => y.comp === l.fd); return { name: l.name, matches: x?.n ?? 0, last: x ? new Date(x.last).toISOString() : null }; }), error: st.error, at: st.at };
}
