/**
 * Automatic football fixtures, odds, live scores and results from API-Football (api-sports.io). Switched on by SPORTS_FEED_KEY.
 * SPORTS_FEED_URL can point at a local mock for testing (defaults to the real API).
 *
 * One sync, at most every few minutes (pages trigger it in the background, a cron job can too, and admins have a button):
 *  1. matches it imported that have kicked off: live score while live betting is on (a new score pauses betting, as when an admin
 *     enters it), the result once the match is over (settled and paid, if auto-settle is on), or cancelled if called off;
 *  2. every few hours, the next days' fixtures in the chosen leagues go into feed_queue;
 *  3. odds for queued fixtures (a fixture is only opened once it has match-result odds) and refreshed odds for open ones.
 * Every call counts against a daily request budget so a free plan (100 a day) is never overrun.
 *
 * Plain TypeScript with explicit .ts imports (like betting.ts) so it also runs from Node scripts and tests.
 */
import { acquireLock, create, get, isConflict, listAll, nowIso, Q, remove, update, type Row } from "./appwrite.ts";
import { checkPrices, CORRECT_SCORES, deriveFromResult, marketKey, MIN_ODDS, parseOdds, type HalfTime } from "../lib/betting.ts";
import { createFixture, setBetting, setLiveScore, settleFixture, updateOdds, voidFixture, type AuditFn, type FixtureRow, type SelectionRow } from "./betting.ts";

const API = () => (process.env.SPORTS_FEED_URL || "https://v3.football.api-sports.io").replace(/\/$/, "");
const KEY = () => process.env.SPORTS_FEED_KEY ?? "";
export const feedEnabled = () => Boolean(KEY());
/** Imported fixtures carry this prefix on ext_id, so they are never confused with fixtures an admin typed in. */
const EXT = "apif:";

export type FeedConfig = {
  /** API-Football league ids to import. */
  leagues: number[];
  /** How many days ahead to import. */
  days: number;
  /** Bookmaker whose prices are copied (8 = Bet365). */
  bookmaker: number;
  /** Shave this % off every imported price (your margin on top of theirs). */
  adjustPct: number;
  autoImport: boolean;
  autoSettle: boolean;
  liveScores: boolean;
  /** Live odds for imported matches with live betting on (paid plans): odds follow the match and betting reopens after a goal. */
  liveOdds: boolean;
  /** Most API calls per day (your plan's limit, less a few spare). 70% is for syncing, 30% for match pages. */
  dailyRequests: number;
};
export const DEFAULT_FEED: FeedConfig = { leagues: [39, 140, 135, 78, 61, 2, 3, 399], days: 2, bookmaker: 8, adjustPct: 0, autoImport: true, autoSettle: true, liveScores: true, liveOdds: false, dailyRequests: 90 };
/** Well-known leagues, so admins can tick names instead of looking up ids. */
export const KNOWN_LEAGUES: [id: number, name: string][] = [
  [39, "Premier League (England)"], [40, "Championship (England)"], [140, "La Liga (Spain)"], [135, "Serie A (Italy)"], [78, "Bundesliga (Germany)"],
  [61, "Ligue 1 (France)"], [94, "Primeira Liga (Portugal)"], [88, "Eredivisie (Netherlands)"], [2, "UEFA Champions League"], [3, "UEFA Europa League"],
  [848, "UEFA Conference League"], [399, "NPFL (Nigeria)"], [12, "CAF Champions League"], [6, "Africa Cup of Nations"], [1, "World Cup"],
];

export type FeedState = { day: string; requests: number; lastRun: string | null; lastImport: string | null; summary: string; error: string | null };
const EMPTY_STATE: FeedState = { day: "", requests: 0, lastRun: null, lastImport: null, summary: "", error: null };

const clampInt = (v: unknown, lo: number, hi: number, d: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : d);
export function cleanConfig(raw: Partial<FeedConfig>): FeedConfig {
  const leagues = Array.isArray(raw.leagues) ? [...new Set(raw.leagues.filter((n) => Number.isInteger(n) && n > 0 && n < 100_000))].slice(0, 30) : DEFAULT_FEED.leagues;
  return {
    leagues,
    days: clampInt(raw.days, 1, 7, DEFAULT_FEED.days),
    bookmaker: clampInt(raw.bookmaker, 1, 1000, DEFAULT_FEED.bookmaker),
    adjustPct: clampInt(raw.adjustPct, 0, 20, DEFAULT_FEED.adjustPct),
    autoImport: typeof raw.autoImport === "boolean" ? raw.autoImport : DEFAULT_FEED.autoImport,
    autoSettle: typeof raw.autoSettle === "boolean" ? raw.autoSettle : DEFAULT_FEED.autoSettle,
    liveScores: typeof raw.liveScores === "boolean" ? raw.liveScores : DEFAULT_FEED.liveScores,
    liveOdds: typeof raw.liveOdds === "boolean" ? raw.liveOdds : DEFAULT_FEED.liveOdds,
    dailyRequests: clampInt(raw.dailyRequests, 10, 1_000_000, DEFAULT_FEED.dailyRequests),
  };
}

async function readJson<T>(id: string, fallback: T): Promise<T> {
  const row = await get<{ value: string }>("settings", id);
  if (!row) return fallback;
  try {
    return { ...fallback, ...(JSON.parse(row.value) as T) };
  } catch {
    return fallback;
  }
}
async function writeJson(id: string, value: unknown, by: string | null = null): Promise<void> {
  const data = { value: JSON.stringify(value), updated_by: by, updated_at: nowIso() };
  if (data.value.length > 500) throw new Error(`${id} is too long to save`);
  if (await get("settings", id)) await update("settings", id, data);
  else await create("settings", id, data);
}

export const getFeedConfig = async () => cleanConfig(await readJson<Partial<FeedConfig>>("feedConfig", DEFAULT_FEED));
export const saveFeedConfig = (c: FeedConfig, by: string) => writeJson("feedConfig", cleanConfig(c), by);
export const getFeedState = () => readJson<FeedState>("feedState", EMPTY_STATE);
/** Fixtures found in the chosen leagues that are waiting for the bookmaker's odds. */
export const feedQueueSize = async () => (await listAll("feed_queue")).length;

// ---------- API-Football response shapes (only the fields used) ----------

type ApiFixture = {
  fixture: { id: number; date: string; status: { short: string; elapsed: number | null } };
  league: { id: number; name: string; country?: string };
  teams: { home: { name: string }; away: { name: string } };
  goals: { home: number | null; away: number | null };
  score?: { halftime?: { home: number | null; away: number | null }; fulltime?: { home: number | null; away: number | null } };
};
export type ApiBet = { name: string; values: { value: string | number; odd: string }[] };
type ApiOdds = { fixture: { id: number }; bookmakers: { id: number; bets: ApiBet[] }[] };

const FINISHED = new Set(["FT", "AET", "PEN"]);
const CALLED_OFF = new Set(["CANC", "ABD", "PST", "AWD", "WO"]);
const LIVE = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);

/**
 * Turn one bookmaker's bets into our "market:outcome" → odds x100, shaving `adjustPct` off each price. Markets that don't map or
 * aren't complete are left out. Double chance and draw no bet are worked out from the match result when the bookmaker has none.
 */
export function mapOdds(bets: ApiBet[], adjustPct = 0): Record<string, number> {
  const out: Record<string, number> = {};
  const put = (key: string, odd: string) => {
    const v = parseOdds(String(odd));
    if (v !== null) out[key] = Math.max(MIN_ODDS, Math.floor((v * (100 - adjustPct)) / 100));
  };
  const side: Record<string, string> = { Home: "home", Draw: "draw", Away: "away" };
  const dc: Record<string, string> = { "Home/Draw": "1x", "Home/Away": "12", "Draw/Away": "x2" };
  for (const bet of bets) {
    for (const { value, odd } of bet.values) {
      const v = String(value).trim();
      if (bet.name === "Match Winner" && side[v]) put(`1x2:${side[v]}`, odd);
      else if (bet.name === "First Half Winner" && side[v]) put(`ht1x2:${side[v]}`, odd);
      else if (bet.name === "Both Teams Score" && (v === "Yes" || v === "No")) put(`btts:${v.toLowerCase()}`, odd);
      else if (bet.name === "Double Chance" && dc[v]) put(`dc:${dc[v]}`, odd);
      else if (bet.name === "Home/Away" && (v === "Home" || v === "Away")) put(`dnb:${side[v]}`, odd);
      else if (bet.name === "Goals Over/Under") {
        const m = /^(Over|Under) (\d+\.5)$/.exec(v);
        if (m && ["1.5", "2.5", "3.5"].includes(m[2]!)) put(`${marketKey("ou", Number(m[2]))}:${m[1]!.toLowerCase()}`, odd);
      } else if (bet.name === "Exact Score") {
        const s = v.replace(":", "-");
        if (CORRECT_SCORES.Football!.includes(s)) put(`cs:${s}`, odd);
      } else if (bet.name === "Handicap Result") {
        const m = /^(Home|Draw|Away) ([+-]?1)$/.exec(v);
        if (m) put(`${marketKey("hc", Number(m[2]))}:${side[m[1]!]}`, odd);
      }
    }
  }
  if (out["1x2:home"] && out["1x2:draw"] && out["1x2:away"]) {
    const derived = deriveFromResult(out["1x2:home"], out["1x2:draw"], out["1x2:away"]);
    for (const market of ["dc", "dnb"]) {
      const keys = Object.keys(derived).filter((k) => k.startsWith(`${market}:`));
      if (!keys.every((k) => out[k])) for (const k of keys) out[k] = derived[k]!;
    }
  }
  // Keep only complete markets football offers.
  const kept: Record<string, number> = {};
  for (const market of new Set(Object.keys(out).map((k) => k.split(":")[0]!))) {
    const checked = checkPrices("Football", Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith(`${market}:`))));
    if ("prices" in checked) Object.assign(kept, checked.prices);
  }
  return kept;
}

// ---------- Sync ----------

class Budget extends Error {}
/** 70% of the daily calls are for syncing; the rest are kept for match pages (head-to-head, tables, live stats). */
const syncBudget = (cfg: FeedConfig) => Math.ceil(cfg.dailyRequests * 0.7);

/**
 * One API call for a match page, counted against its own daily share (30% of the limit). Null when the feed is off, the share is
 * used up or the call fails: match pages then simply show less.
 */
export async function apiGetExtra<T>(path: string): Promise<T[] | null> {
  if (!feedEnabled()) return null;
  const cfg = await getFeedConfig();
  const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
  const st = await readJson<{ day: string; requests: number }>("feedExtra", { day: "", requests: 0 });
  const used = st.day === today ? st.requests : 0;
  if (used >= Math.max(5, cfg.dailyRequests - syncBudget(cfg))) return null;
  await writeJson("feedExtra", { day: today, requests: used + 1 }).catch(() => {});
  try {
    const res = await fetch(API() + path, { headers: { "x-apisports-key": KEY() }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { response?: T[]; errors?: unknown };
    if (body.errors && typeof body.errors === "object" && Object.keys(body.errors as object).length) return null;
    return body.response ?? [];
  } catch {
    return null;
  }
}
type Call = <T>(path: string) => Promise<T[]>;
/** A match waiting for odds is checked again after this long. */
const QUEUE_RECHECK_MS = 2 * 3_600_000;
/** Most API calls in one sync, under API-Football's per-minute limit. */
const PER_SYNC = 9;
type Imported = FixtureRow & { ext_id?: string | null; odds_at?: string | null };

export type SyncResult = { ran: boolean; summary: string; error?: string };

/**
 * One sync. Returns without calling the API when it isn't due (unless `force`), when another sync is running, or when the feed
 * is off. Never throws for API problems: they are recorded in the feed state for the admin page.
 */
export async function syncFeed(opts: { force?: boolean; audit?: AuditFn; now?: number } = {}): Promise<SyncResult> {
  if (!feedEnabled()) return { ran: false, summary: "The data feed isn't connected (SPORTS_FEED_KEY is not set)." };
  const now = opts.now ?? Date.now();
  const state = await getFeedState();
  const cfg = await getFeedConfig();
  const started = (await listImported(["open", "closed"])).filter((f) => new Date(f.starts_at).getTime() <= now);
  // Due every 10 minutes, or every minute while an imported match with live betting is being played.
  const every = started.some((f) => f.in_play) && cfg.liveScores ? 60_000 : 10 * 60_000;
  if (!opts.force && state.lastRun && now - new Date(state.lastRun).getTime() < every) return { ran: false, summary: "Not due yet." };

  let release: () => Promise<void>;
  try {
    release = await acquireLock("feed-sync", 0);
  } catch {
    return { ran: false, summary: "A sync is already running." };
  }
  const today = new Date(now + 3_600_000).toISOString().slice(0, 10);
  const used = { n: state.day === today ? state.requests : 0 };
  // API-Football also limits requests per minute (about 10 on the free plan): one sync makes at most PER_SYNC calls, and a
  // "too many requests" answer pauses the sync until the next one instead of failing it. Syncs run every 10 minutes.
  let thisRun = 0;
  const call: Call = async <T,>(path: string): Promise<T[]> => {
    if (used.n >= syncBudget(cfg)) throw new Budget(`Daily request limit for syncing (${syncBudget(cfg)} of ${cfg.dailyRequests}) reached; the feed carries on tomorrow.`);
    if (thisRun >= PER_SYNC) throw new Budget("The rest carries on in the next sync (API-Football allows only a few requests a minute).");
    used.n++;
    thisRun++;
    const res = await fetch(API() + path, { headers: { "x-apisports-key": KEY() }, signal: AbortSignal.timeout(20_000) });
    if (res.status === 429) throw new Budget("API-Football asked to slow down; the rest carries on in the next sync.");
    if (!res.ok) throw new Error(`API-Football answered ${res.status} on ${path.split("?")[0]}`);
    const body = (await res.json()) as { response?: T[]; errors?: unknown };
    const errors = body.errors && typeof body.errors === "object" ? Object.values(body.errors as Record<string, string>) : [];
    if (errors.length) throw new Error(`API-Football: ${String(errors[0]).slice(0, 120)}`);
    return body.response ?? [];
  };
  const notes: string[] = [];
  let error: string | null = null;
  let lastImport = state.lastImport;
  try {
    // Results first, but a problem there must not stop new matches and odds from coming in.
    if (started.length) {
      try {
        await results(started, cfg, call, opts.audit, notes);
      } catch (e) {
        if (e instanceof Budget) throw e;
        error = `Results: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    if (cfg.autoImport && cfg.leagues.length > 0 && (opts.force || !lastImport || now - new Date(lastImport).getTime() > 6 * 3_600_000)) {
      await importFixtures(cfg, call, notes, now);
      lastImport = new Date(now).toISOString();
    }
    await refreshOdds(cfg, call, opts.audit, notes, now);
  } catch (e) {
    error = e instanceof Budget ? error : e instanceof Error ? e.message : String(e);
    if (e instanceof Budget) notes.push(e.message);
  } finally {
    const next: FeedState = { day: today, requests: used.n, lastRun: new Date(now).toISOString(), lastImport, summary: (notes.join(" ") || "Nothing new.").slice(0, 220), error: error?.slice(0, 140) ?? null };
    await writeJson("feedState", next).catch((e) => console.error("[feed] could not save state:", e));
    await release();
  }
  return { ran: true, summary: notes.join(" ") || "Nothing new.", ...(error ? { error } : {}) };
}

const listImported = (status: string[]) => listAll<Imported>("fixtures", [Q.isNotNull("ext_id"), Q.equal("status", status)]);
const extNum = (f: { ext_id?: string | null }) => Number(String(f.ext_id).slice(EXT.length));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function results(started: Row<Imported>[], cfg: FeedConfig, call: Call, audit: AuditFn | undefined, notes: string[]) {
  let settled = 0, cancelled = 0, scores = 0, liveUpdated = 0;
  // One request per match day (Nigeria time) covers all of that day's matches. (Asking for several matches by id isn't allowed
  // on the free API-Football plan.)
  const byDay = new Map<string, Row<Imported>[]>();
  for (const f of started) {
    const day = new Date(new Date(f.starts_at).getTime() + 3_600_000).toISOString().slice(0, 10);
    byDay.set(day, [...(byDay.get(day) ?? []), f]);
  }
  for (const [day, batch] of byDay) {
    let data: ApiFixture[];
    try {
      data = await call<ApiFixture>(`/fixtures?date=${day}&timezone=Africa/Lagos`);
    } catch (e) {
      // e.g. a day the free plan can't look up any more: note it and carry on with the other days.
      if (e instanceof Budget) throw e;
      notes.push(`Results for ${day}: ${e instanceof Error ? e.message : String(e)} (${batch.length} match${batch.length === 1 ? "" : "es"} - settle or cancel by hand in Admin → Fixtures).`);
      continue;
    }
    for (const api of data) {
      const f = batch.find((b) => extNum(b) === api.fixture.id);
      if (!f) continue;
      const st = api.fixture.status.short;
      if (FINISHED.has(st)) {
        if (!cfg.autoSettle) continue;
        // Bets are settled on the score after 90 minutes; extra time and penalties don't count.
        const ft = api.score?.fulltime?.home != null && api.score.fulltime.away != null ? api.score.fulltime : api.goals;
        const h = api.score?.halftime;
        const ht: HalfTime = h?.home != null && h.away != null ? { home: h.home, away: h.away } : null;
        if (ft.home == null || ft.away == null) continue;
        const r = await settleFixture(f.$id, ft.home, ft.away, audit, ht);
        if (r.ok) settled++;
        else notes.push(`${f.home} v ${f.away}: ${r.error}`);
      } else if (CALLED_OFF.has(st)) {
        if ((await voidFixture(f.$id, audit)).ok) cancelled++;
      } else if (LIVE.has(st) && f.in_play && cfg.liveScores && api.goals.home != null && api.goals.away != null) {
        if (api.goals.home !== (f.live_home ?? 0) || api.goals.away !== (f.live_away ?? 0)) {
          await setLiveScore(f.$id, api.goals.home, api.goals.away, st === "HT" ? "HT" : api.fixture.status.elapsed ? `${api.fixture.status.elapsed}'` : st, audit);
          scores++;
        }
        // Live odds (paid plans): prices follow the match, betting pauses while the bookmaker suspends them and reopens after.
        if (cfg.liveOdds && (await liveOdds(f, call, audit))) liveUpdated++;
      }
    }
  }
  if (settled) notes.push(`${plural(settled, "result")} settled.`);
  if (cancelled) notes.push(`${cancelled} called-off match${cancelled === 1 ? "" : "es"} cancelled.`);
  if (scores) notes.push(`${plural(scores, "live score")} updated; betting is paused on each until the odds are changed.`);
  if (liveUpdated) notes.push(`Live odds updated on ${plural(liveUpdated, "match", )}.`.replace("matchs", "matches"));
}

type LiveOdds = { fixture: { id: number }; status?: { stopped?: boolean; blocked?: boolean; finished?: boolean }; odds?: { name: string; values: { value: string; odd: string; handicap?: string | null; main?: boolean | null; suspended?: boolean }[] }[] };

/** Map the live odds endpoint's markets to ours: full-time result, both teams to score, and the main goals line if it is x.5. */
export function mapLiveOdds(bets: NonNullable<LiveOdds["odds"]>): { prices: Record<string, number>; suspended: boolean } {
  const out: Record<string, number> = {};
  let suspended = false;
  const side: Record<string, string> = { Home: "home", Draw: "draw", Away: "away", "1": "home", X: "draw", "2": "away" };
  for (const b of bets) {
    for (const v of b.values) {
      const odd = parseOdds(String(v.odd));
      if (odd === null) continue;
      if ((b.name === "Fulltime Result" || b.name === "Match Winner") && side[v.value]) {
        out[`1x2:${side[v.value]}`] = odd;
        if (v.suspended) suspended = true;
      } else if (b.name === "Both Teams To Score" && (v.value === "Yes" || v.value === "No")) out[`btts:${v.value.toLowerCase()}`] = odd;
      else if (b.name.includes("Over/Under") && (v.value === "Over" || v.value === "Under") && v.main !== false && /^\d+\.5$/.test(String(v.handicap ?? ""))) {
        out[`${marketKey("ou", Number(v.handicap))}:${v.value.toLowerCase()}`] = odd;
      }
    }
  }
  const kept: Record<string, number> = {};
  for (const market of new Set(Object.keys(out).map((k) => k.split(":")[0]!))) {
    const checked = checkPrices("Football", Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith(`${market}:`))));
    if ("prices" in checked) Object.assign(kept, checked.prices);
  }
  return { prices: kept, suspended };
}

/** Copy live odds onto an imported match with live betting on. Returns true when anything changed. */
async function liveOdds(f: Row<Imported>, call: Call, audit: AuditFn | undefined): Promise<boolean> {
  const rows = await call<LiveOdds>(`/odds/live?fixture=${extNum(f)}`);
  const live = rows[0];
  if (!live?.odds?.length) return false;
  const { prices, suspended } = mapLiveOdds(live.odds);
  const stopped = suspended || live.status?.stopped || live.status?.blocked || live.status?.finished;
  if (stopped) {
    if (f.status === "open") return (await setBetting(f.$id, false, audit)).ok;
    return false;
  }
  if (!prices["1x2:home"]) return false;
  const current = new Map((await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id)])).map((s) => [`${s.market}:${s.outcome}`, s.odds]));
  // Only markets the match already offers are updated live; new markets aren't added mid-match.
  const changes = Object.fromEntries(Object.entries(prices).filter(([k, v]) => current.has(k) && current.get(k) !== v));
  let changed = false;
  if (Object.keys(changes).length) changed = (await updateOdds(f.$id, changes, audit)).ok;
  // A goal paused betting; fresh odds from the bookmaker reopen it.
  const fresh = await get<FixtureRow>("fixtures", f.$id);
  if (fresh?.status === "closed" && (changed || Object.keys(changes).length === 0)) changed = (await setBetting(f.$id, true, audit)).ok || changed;
  return changed;
}

/**
 * Fixtures in the chosen leagues go into feed_queue (row id = API fixture id) until the bookmaker publishes odds for them;
 * only then are they opened for betting.
 */
async function importFixtures(cfg: FeedConfig, call: Call, notes: string[], now: number) {
  const have = new Set((await listAll<{ ext_id: string | null }>("fixtures", [Q.isNotNull("ext_id")])).map((f) => f.ext_id));
  const queued = new Set((await listAll("feed_queue")).map((q) => q.$id));
  let found = 0, added = 0;
  for (let d = 0; d < cfg.days; d++) {
    const day = new Date(now + d * 86_400_000 + 3_600_000).toISOString().slice(0, 10);
    let data: ApiFixture[];
    try {
      data = await call<ApiFixture>(`/fixtures?date=${day}&timezone=Africa/Lagos`);
    } catch (e) {
      // Free API-Football plans only cover yesterday, today and tomorrow: stop at the last day the plan allows
      // and carry on with the rest of the sync (odds, results) instead of failing it.
      if (d > 0 && e instanceof Error && /free plans? do not have access/i.test(e.message)) {
        notes.push(`Your API-Football plan covers fixtures up to ${new Date(now + (d - 1) * 86_400_000 + 3_600_000).toISOString().slice(0, 10)}.`);
        break;
      }
      throw e;
    }
    for (const api of data) {
      if (!cfg.leagues.includes(api.league.id) || api.fixture.status.short !== "NS") continue;
      if (new Date(api.fixture.date).getTime() < now + 30 * 60_000) continue;
      found++;
      const id = String(api.fixture.id);
      if (have.has(`${EXT}${id}`) || queued.has(id)) continue;
      const country = api.league.country ?? "";
      const league = country && country !== "World" && !api.league.name.includes(country) ? `${api.league.name} (${country})` : api.league.name;
      try {
        await create("feed_queue", id, { league: league.slice(0, 100), home: api.teams.home.name.slice(0, 100), away: api.teams.away.name.slice(0, 100), starts_at: new Date(api.fixture.date).toISOString(), created_at: nowIso() });
        queued.add(id);
        added++;
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
    }
  }
  notes.push(`${plural(found, "fixture")} found in your leagues, ${added} new.`);
}

async function refreshOdds(cfg: FeedConfig, call: Call, audit: AuditFn | undefined, notes: string[], now: number) {
  let opened = 0, updated = 0;
  const pricesFor = async (apiId: number | string) => {
    const rows = await call<ApiOdds>(`/odds?fixture=${apiId}&bookmaker=${cfg.bookmaker}`);
    return mapOdds(rows[0]?.bookmakers.find((b) => b.id === cfg.bookmaker)?.bets ?? [], cfg.adjustPct);
  };
  try {
    // Queued fixtures first: they can't be bet on until they have odds.
    for (const w of await listAll<{ league: string; home: string; away: string; starts_at: string; checked_at: string | null }>("feed_queue", [Q.asc("starts_at")])) {
      if (new Date(w.starts_at).getTime() < now + 30 * 60_000) {
        await remove("feed_queue", w.$id); // Kicking off soon and still no odds: leave this one out.
        continue;
      }
      // Each waiting match is asked about at most every 2 hours, so the daily calls last all day.
      if (w.checked_at && now - new Date(w.checked_at).getTime() < QUEUE_RECHECK_MS) continue;
      const prices = await pricesFor(w.$id);
      if (!prices["1x2:home"]) {
        await update("feed_queue", w.$id, { checked_at: nowIso() }); // No odds published yet; try again later.
        continue;
      }
      try {
        await createFixture({ sport: "Football", league: w.league, home: w.home, away: w.away, startsAt: w.starts_at, odds: prices, extId: `${EXT}${w.$id}` }, audit);
        opened++;
      } catch (e) {
        if (!isConflict(e)) throw e; // Already opened by another sync.
      }
      await remove("feed_queue", w.$id);
    }
    // Then open fixtures whose odds are more than 6 hours old, soonest first.
    const stale = (await listImported(["open"]))
      .filter((f) => new Date(f.starts_at).getTime() > now + 10 * 60_000 && (!f.odds_at || now - new Date(f.odds_at).getTime() > 6 * 3_600_000))
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    for (const f of stale) {
      const prices = await pricesFor(extNum(f));
      const current = new Map((await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id)])).map((s) => [`${s.market}:${s.outcome}`, s.odds]));
      // New markets are added only when complete (updateOdds checks that); changed prices are updated.
      const changes = Object.fromEntries(Object.entries(prices).filter(([k, v]) => current.get(k) !== v));
      if (Object.keys(changes).length && (await updateOdds(f.$id, changes, audit)).ok) updated++;
      await update("fixtures", f.$id, { odds_at: nowIso() });
    }
  } finally {
    if (opened) notes.push(`${plural(opened, "new fixture")} opened for betting.`);
    if (updated) notes.push(`Odds refreshed on ${plural(updated, "fixture")}.`);
  }
}
