/**
 * Free football feed (for AI Tips, match pages, Tipster Battle, Fantasy 5 while the paid feed is off):
 *  - The Odds API (the-odds-api.com, free plan: 500 credits a month): fixtures and match-result + over/under 2.5 prices, as a
 *    sharp-weighted consensus of Pinnacle, the exchanges and six UK bookmakers (sharpConsensus). Each league is fetched at most once a day (2 credits), and only for leagues with
 *    matches in the next 36 hours, so a month stays well inside the free credits. Credits left are read from every answer and
 *    fetching stops near zero.
 *  - football-data.org (free plan): which leagues play soon, and full-time results, matched to our fixtures by team names and
 *    kick-off time; postponed or cancelled matches are voided.
 *  - Odds-only leagues (Europa League, Conference League: not on football-data.org's free plan): The Odds API's free events list
 *    says whether they play in the next 36 hours (0 credits), odds as above, and full-time results from its scores endpoint
 *    (2 credits, at most every 3 hours per league and only while one of their matches is waiting for a result), matched to our
 *    fixture exactly by its event id.
 *  - The eight football leagues the team-strength model covers: from football-data.org's free fixture list, priced from the free
 *    bookmaker odds in football-data.co.uk's fixtures file (freeodds.ts), or by our model (src/lib/ownodds.ts) inside 20 hours of
 *    kick-off when the file doesn't list the match; margin in Admin → Settings. No odds credits. ext_id "free:fd<match id>".
 *  - Our own winner odds for basketball, ice hockey, NFL and tennis (src/lib/elo.ts, ratings from results settled here): the
 *    free events list gives the matches, and a league only costs an odds call on a day when one of its matches can't be priced.
 * On when FOOTBALL_DATA_KEY is set; ODDS_API_KEY adds bookmaker odds for the other leagues and sports. Fixtures priced from
 * The Odds API carry ext_id "free:<odds event id>".
 * Results arrive after full time (no live scores on the free plans), so this feed is meant for tips and information; a betting
 * site taking real money should use a paid, licensed feed.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { acquireLock, create, get, listAll, nowIso, Q, update } from "./appwrite.ts";
import { createFixture, settleFixture, voidFixture, type AuditFn, type FixtureRow } from "./betting.ts";
import { ownFootballPrices } from "../lib/ownodds.ts";
import { ELO_SPORTS, eloChance, eloPrices, type EloTable } from "../lib/elo.ts";
import { eloTables, forgetElo } from "./eloratings.ts";
import { shinChances } from "../lib/builder.ts";
import { EXTRA_LEAGUES, EXTRA_RESULT_DAYS, extraExtId, extraPrices, extraResults, FDCUK_DIV, freeOddsFor, freeOddsRows, isExtraFixture, ukKickoff } from "./freeodds.ts";

const ODDS_API = () => (process.env.ODDS_API_URL || "https://api.the-odds-api.com").replace(/\/$/, "");
const FD_API = () => (process.env.FOOTBALL_DATA_URL || "https://api.football-data.org").replace(/\/$/, "");
/** Keys as pasted into Vercel, without stray spaces, line breaks or quote marks. */
const key = (name: "ODDS_API_KEY" | "FOOTBALL_DATA_KEY") => {
  const raw = (process.env[name] ?? "").trim().replace(/^["']|["']$/g, "").trim();
  // Both services' keys are 32 letters/digits. If a label came along in the paste ("API Token: 4786…"), keep just the key.
  return raw.match(/[A-Za-z0-9]{32}/)?.[0] ?? raw;
};
/** The football-data.org key, cleaned the same way (for the public football hub, scores.ts). */
export const footballDataKey = () => key("FOOTBALL_DATA_KEY");
/** On with football-data.org alone (our own football odds); The Odds API adds bookmaker odds and the other sports. */
export const freeFeedEnabled = () => Boolean(key("FOOTBALL_DATA_KEY"));
const oddsApiOn = () => Boolean(key("ODDS_API_KEY"));
/** "Our own football odds: margin" (Admin → Settings, %); 0 = bookmaker odds instead. */
/** Fixtures we priced ourselves carry this in created_by, so their results can be checked. */
const OWN_BY = "own-odds";
/** The auto-adjust keeps the margin in this range (%). */
const MARGIN_MIN = 6, MARGIN_MAX = 14;

/**
 * Once a day: how members did on our own-priced matches over the last 30 days (every settled pick: won = its odds back,
 * lost = 0). Getting back more than they staked means our prices are too generous → margin +1; getting back under 88% means
 * we can afford better prices → margin −1. Needs 100+ settled picks; never changes a margin of 0 (own odds switched off).
 */
async function tuneMargin(now: number): Promise<string | null> {
  const margin = await ownMargin();
  if (margin <= 0) return null;
  const fx = await listAll<{ $id: string }>("fixtures", [Q.equal("created_by", OWN_BY), Q.equal("status", "settled"), Q.gt("starts_at", new Date(now - 30 * 86_400_000).toISOString()), Q.limit(3000), Q.select([])]);
  if (!fx.length) return null;
  const legs: { odds: number; status: string }[] = [];
  for (let i = 0; i < fx.length; i += 200) legs.push(...(await listAll<{ odds: number; status: string }>("bet_legs", [Q.equal("fixture_id", fx.slice(i, i + 200).map((f) => f.$id)), Q.equal("status", ["won", "lost"]), Q.limit(20_000)])));
  if (legs.length < 100) return null;
  const back = legs.reduce((a, l) => a + (l.status === "won" ? l.odds / 100 : 0), 0) / legs.length;
  const next = back > 1 ? Math.min(MARGIN_MAX, margin + 1) : back < 0.88 ? Math.max(MARGIN_MIN, margin - 1) : margin;
  if (next === margin) return null;
  const value = String(next);
  if (await get("settings", "ownOddsMargin")) await update("settings", "ownOddsMargin", { value, updated_by: null, updated_at: nowIso() });
  else await create("settings", "ownOddsMargin", { value, updated_by: null, updated_at: nowIso() });
  return `own odds margin ${margin}% → ${next}% (members got back ${Math.round(back * 100)}% of stakes on ${legs.length} picks)`;
}

async function ownMargin(): Promise<number> {
  const row = await get<{ value: string }>("settings", "ownOddsMargin").catch(() => null);
  const n = row ? Number(row.value) : 8;
  return Number.isFinite(n) && n >= 0 ? Math.min(25, n) : 8;
}
const EXT = "free:";
const HOUR = 3_600_000;

/** Leagues: The Odds API sport key ↔ football-data.org competition code, and the name shown on the site. */
export const FREE_LEAGUES: { odds: string; fd: string; name: string }[] = [
  { odds: "soccer_epl", fd: "PL", name: "Premier League" },
  { odds: "soccer_spain_la_liga", fd: "PD", name: "La Liga" },
  { odds: "soccer_italy_serie_a", fd: "SA", name: "Serie A" },
  { odds: "soccer_germany_bundesliga", fd: "BL1", name: "Bundesliga" },
  { odds: "soccer_france_ligue_one", fd: "FL1", name: "Ligue 1" },
  { odds: "soccer_uefa_champs_league", fd: "CL", name: "Champions League" },
  { odds: "soccer_efl_champ", fd: "ELC", name: "Championship (England)" },
  { odds: "soccer_netherlands_eredivisie", fd: "DED", name: "Eredivisie" },
  { odds: "soccer_portugal_primeira_liga", fd: "PPL", name: "Primeira Liga" },
  // Brazil (season = calendar year, April to December). Not in the free odds file: priced from The Odds API, our model as fallback.
  { odds: "soccer_brazil_campeonato", fd: "BSA", name: "Brasileirão Série A" },
];
/** Leagues with odds and results from The Odds API alone (football-data.org's free plan doesn't have them). */
/** offer: false = no new matches are listed (old ones still get their results or are voided). */
/** minCredits: listed only while The Odds API has at least this many credits left this month (a paid plan); on the free plan's
 * 500 a month they stay off, so the leagues already listed keep their odds and results. */
export type OddsLeague = { odds: string; name: string; sport: string; markets: string; scores: boolean; offer?: false; minCredits?: number };
/** More football for quiet weekdays, switched on by a paid Odds API plan (see minCredits): odds and results from The Odds API. */
const PAID_PLAN_CREDITS = 2000;
const MORE_FOOTBALL: [string, string][] = [
  ["soccer_spl", "Scottish Premiership"], ["soccer_belgium_first_div", "Belgian Pro League"], ["soccer_turkey_super_league", "Turkish Süper Lig"],
  ["soccer_greece_super_league", "Greek Super League"], ["soccer_england_league1", "League One (England)"], ["soccer_england_league2", "League Two (England)"],
  ["soccer_spain_segunda_division", "La Liga 2"], ["soccer_italy_serie_b", "Serie B"], ["soccer_germany_bundesliga2", "2. Bundesliga"],
  ["soccer_france_ligue_two", "Ligue 2"], ["soccer_switzerland_superleague", "Swiss Super League"], ["soccer_austria_bundesliga", "Austrian Bundesliga"],
  ["soccer_denmark_superliga", "Danish Superliga"], ["soccer_norway_eliteserien", "Eliteserien (Norway)"], ["soccer_sweden_allsvenskan", "Allsvenskan (Sweden)"],
  ["soccer_usa_mls", "MLS"], ["soccer_mexico_ligamx", "Liga MX"], ["soccer_argentina_primera_division", "Argentine Primera"], ["soccer_japan_j_league", "J1 League"],
];
export const ODDS_ONLY_LEAGUES: OddsLeague[] = [
  { odds: "soccer_uefa_europa_league", name: "Europa League", sport: "Football", markets: "h2h,totals", scores: true },
  { odds: "soccer_uefa_europa_conference_league", name: "Conference League", sport: "Football", markets: "h2h,totals", scores: true },
  ...MORE_FOOTBALL.map(([odds, name]): OddsLeague => ({ odds, name, sport: "Football", markets: "h2h,totals", scores: true, minCredits: PAID_PLAN_CREDITS })),
  // Other sports: winner (moneyline) and, where the sport has a score, the main total. Every result arrives by itself from the
  // scores endpoint (tennis as sets won; MMA / boxing as the winner where the feed gives one). Anything still without a result
  // 3 days after the start is voided automatically (stakes back), so no result ever has to be typed in by hand.
  { odds: "basketball_nba", name: "NBA", sport: "Basketball", markets: "h2h,totals", scores: true },
  { odds: "basketball_euroleague", name: "EuroLeague", sport: "Basketball", markets: "h2h,totals", scores: true },
  { odds: "icehockey_nhl", name: "NHL", sport: "Ice Hockey", markets: "h2h,totals", scores: true },
  { odds: "americanfootball_nfl", name: "NFL", sport: "American Football", markets: "h2h,totals", scores: true },
  { odds: "mma_mixed_martial_arts", name: "MMA", sport: "MMA", markets: "h2h", scores: true },
  // Boxing: the scores feed never reported a single boxing result (every bout ended voided), so a winning bet could only ever be
  // refunded. No new bouts are listed until results come in by themselves.
  { odds: "boxing_boxing", name: "Boxing", sport: "Boxing", markets: "h2h", scores: true, offer: false },
];

/**
 * Tennis tournaments (ATP / WTA) from the free sports list (no credits), cached for 6 hours. Up to 4 that are on right now are
 * offered; every other one stays listed with offer: false, so a tournament that has just ended (or slipped out of the 4) still gets
 * its results and its 3-day call-off instead of being stuck open for ever.
 */
let tennisCache: { at: number; list: OddsLeague[] } | null = null;
async function tennisLeagues(): Promise<OddsLeague[]> {
  if (tennisCache && Date.now() - tennisCache.at < 6 * HOUR) return tennisCache.list;
  try {
    const res = await fetch(`${ODDS_API()}/v4/sports?all=true&apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}`, { signal: AbortSignal.timeout(20_000) });
    const all = (res.ok ? ((await res.json()) as { key: string; title: string; active: boolean }[]) : []).filter((x) => /^tennis_(atp|wta)_/.test(x.key));
    const on = all.filter((x) => x.active).slice(0, 4);
    const list = [...on, ...all.filter((x) => !on.includes(x))].map((x): OddsLeague => ({ odds: x.key, name: x.title.slice(0, 60), sport: "Tennis", markets: "h2h", scores: true, ...(on.includes(x) ? {} : { offer: false as const }) }));
    tennisCache = { at: Date.now(), list };
    return list;
  } catch {
    return tennisCache?.list ?? [];
  }
}
/** Every odds-only league the feed handles right now. */
export async function oddsLeagues(): Promise<OddsLeague[]> {
  return [...ODDS_ONLY_LEAGUES, ...(await tennisLeagues())];
}
/** League names the paid feed (API-Football) used, for matching its old fixtures. */
export const PAID_NAMES: Record<string, string[]> = { CL: ["UEFA Champions League", "Champions League"], ELC: ["Championship"], PD: ["La Liga", "LaLiga"], DED: ["Eredivisie"], PPL: ["Primeira Liga", "Liga Portugal"] };
/** Stop fetching odds when fewer credits than this are left this month. */
const KEEP_CREDITS = 20;
/** Odds spread over the month: this many credits are kept back for every day left, so the allowance can't all go by mid-month. Results may use them. */
// 4, not 8 (Nov 2026, owner's choice): live betting needs matches on offer now, so more of the month's credits go to odds.
const RESERVE_PER_DAY = 4;
const daysLeftInMonth = (t: number) => { const d = new Date(t); return Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - t) / 86_400_000)); };

type State = { lastRun: string | null; oddsDay: Record<string, string>; credits: number | null; summary: string; error: string | null; scoresAt?: Record<string, string>; marginDay?: string; noScores?: Record<string, string> };
/** Is this league marked as one whose results the feed doesn't give (for 7 days, then it's tried again)? */
const noResultsFeed = (st: State, odds: string, now: number) => Boolean(st.noScores?.[odds] && now - Date.parse(st.noScores[odds]!) < 7 * 86_400_000);
/** A fresh empty state each time (the sync writes into oddsDay / scoresAt, so a shared object would carry over between runs). */
const empty = (): State => ({ lastRun: null, oddsDay: {}, credits: null, summary: "", error: null, scoresAt: {} });
export async function freeFeedState(): Promise<State> {
  const r = await get<{ value: string }>("settings", "freeFeedState");
  try {
    const s = r ? (JSON.parse(r.value) as Partial<State>) : {};
    return { ...empty(), ...s, oddsDay: { ...s.oddsDay }, scoresAt: { ...s.scoresAt } };
  } catch {
    return empty();
  }
}
async function saveState(s: State) {
  const value = JSON.stringify(s);
  if (await get("settings", "freeFeedState")) await update("settings", "freeFeedState", { value, updated_at: nowIso() });
  else await create("settings", "freeFeedState", { value, updated_by: null, updated_at: nowIso() });
}

// ---------- team names ----------
const NOISE = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ss", "us", "club", "de", "the", "sv", "vfb", "vfl", "tsg", "rc", "rcd", "ud", "cd", "sd", "ca", "and", "calcio", "football", "hotspur", "albion", "1899", "1846", "1909", "1904", "1913", "04", "05", "07", "1", "fk", "sk", "bk"]);
const WORD: Record<string, string> = { munchen: "munich", internazionale: "inter", milano: "milan", lisboa: "lisbon", cp: "lisbon", hove: "", saint: "st", kobenhavn: "copenhagen", omonia: "omonoia", olympiacos: "olympiakos" };
const ALIAS: Record<string, string> = { spurs: "tottenham", wolves: "wolverhampton", "man utd": "manchester united", "man united": "manchester united", "man city": "manchester city", inter: "internazionale", psg: "paris saint germain" };
export function teamKey(name: string): string[] {
  let n = name.toLowerCase().replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/đ/g, "d").replace(/ł/g, "l").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  n = ALIAS[n] ?? n;
  return n
    .split(" ")
    .map((t) => (t in WORD ? WORD[t]! : t))
    .filter((t) => t && !NOISE.has(t) && !/^\d+$/.test(t));
}
/** How alike two team names are, 0 to 1 (shared words over the shorter name). */
export function sameTeam(a: string, b: string): number {
  const x = teamKey(a), y = teamKey(b);
  if (!x.length || !y.length) return 0;
  const shared = x.filter((t) => y.includes(t) || y.some((u) => u.length >= 4 && t.length >= 4 && (u.startsWith(t) || t.startsWith(u)))).length;
  return shared / Math.min(x.length, y.length);
}

// ---------- the two APIs ----------
type OddsEvent = { id: string; commence_time: string; home_team: string; away_team: string; bookmakers: { key?: string; markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[] };
type OddsScore = { id: string; completed: boolean; home_team: string; away_team: string; scores: { name: string; score: string }[] | null };
/** Matches of one odds sport in the coming days, without prices: free (no credits). */
async function oddsEvents(sport: string): Promise<{ id: string; commence_time: string; home_team: string; away_team: string }[]> {
  const res = await fetch(`${ODDS_API()}/v4/sports/${sport}/events?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&dateFormat=iso`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`The Odds API events: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return (await res.json()) as { id: string; commence_time: string; home_team: string; away_team: string }[];
}
/** Credits left, from the free sports list (no credits). Without this the count would stay at its last value after the monthly reset, because a site with no credits stops making the calls that report it. */
async function oddsCreditsNow(): Promise<number | null> {
  const res = await fetch(`${ODDS_API()}/v4/sports?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}`, { signal: AbortSignal.timeout(15_000) });
  const credits = Number(res.headers.get("x-requests-remaining") ?? NaN);
  return res.ok && Number.isFinite(credits) ? credits : null;
}
/** Results of the last 3 days for one odds sport (2 credits). */
async function oddsScores(sport: string): Promise<{ scores: OddsScore[]; credits: number | null }> {
  const res = await fetch(`${ODDS_API()}/v4/sports/${sport}/scores?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&daysFrom=3&dateFormat=iso`, { signal: AbortSignal.timeout(30_000) });
  const credits = Number(res.headers.get("x-requests-remaining") ?? NaN);
  if (!res.ok) throw new Error(`The Odds API scores: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return { scores: (await res.json()) as OddsScore[], credits: Number.isFinite(credits) ? credits : null };
}
export type FdMatch = { id: number; utcDate: string; status: string; homeTeam: { name: string; shortName?: string }; awayTeam: { name: string; shortName?: string }; score: { fullTime: { home: number | null; away: number | null }; halfTime?: { home: number | null; away: number | null } }; competition?: { code: string } };

export async function oddsFor(sport: string, markets = "h2h,totals"): Promise<{ events: OddsEvent[]; credits: number | null }> {
  const url = `${ODDS_API()}/v4/sports/${sport}/odds?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&bookmakers=${ODDS_BOOKMAKERS}&markets=${markets}&oddsFormat=decimal&dateFormat=iso`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  const credits = Number(res.headers.get("x-requests-remaining") ?? NaN);
  if (!res.ok) throw new Error(`The Odds API: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return { events: (await res.json()) as OddsEvent[], credits: Number.isFinite(credits) ? credits : null };
}
export async function fdMatches(from: string, to: string): Promise<FdMatch[]> {
  const res = await fetch(`${FD_API()}/v4/matches?dateFrom=${from}&dateTo=${to}&competitions=${FREE_LEAGUES.map((l) => l.fd).join(",")}`, {
    headers: { "X-Auth-Token": key("FOOTBALL_DATA_KEY") }, signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const k = key("FOOTBALL_DATA_KEY");
    // Show just enough of the key to compare it with the one in the server settings (never the whole key).
    throw new Error(`football-data.org: ${res.status} ${(await res.text()).slice(0, 100)} (key in use: ${k.length} characters, starts "${k.slice(0, 4)}", ends "${k.slice(-2)}")`);
  }
  return ((await res.json()) as { matches?: FdMatch[] }).matches ?? [];
}

/** Our fixture's match on football-data.org: same league, kick-off within 3 hours, both names agree, one clear best match. */
export function findFdMatch(f: { league: string; home: string; away: string; starts_at: string }, fd: FdMatch[]): FdMatch | undefined {
  const ko = Date.parse(f.starts_at);
  const code = FREE_LEAGUES.find((l) => l.name === f.league || PAID_NAMES[l.fd]?.includes(f.league))?.fd;
  const cands = fd
    .filter((x) => (!code || x.competition?.code === code) && Math.abs(Date.parse(x.utcDate) - ko) < 3 * HOUR)
    .map((x) => {
      const h = Math.max(sameTeam(f.home, x.homeTeam.name), sameTeam(f.home, x.homeTeam.shortName ?? ""));
      const a = Math.max(sameTeam(f.away, x.awayTeam.name), sameTeam(f.away, x.awayTeam.shortName ?? ""));
      return { x, ok: h >= 0.5 && a >= 0.5, s: h + a };
    })
    .filter((c) => c.ok)
    .sort((a, b) => b.s - a.s);
  return cands.length && (cands.length === 1 || cands[0]!.s > cands[1]!.s) ? cands[0]!.x : undefined;
}
/** Leagues whose live scores the free feed has. */
export const liveCovered = (league: string) => FREE_LEAGUES.some((l) => l.name === league || PAID_NAMES[l.fd]?.includes(league));

/** One competition's finished matches for one season (season = the year it starts), for the prediction engine's history. */
export async function fdSeason(code: string, season: number): Promise<FdMatch[]> {
  const res = await fetch(`${FD_API()}/v4/competitions/${code}/matches?season=${season}&status=FINISHED`, { headers: { "X-Auth-Token": key("FOOTBALL_DATA_KEY") }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`football-data.org ${code} ${season}: ${res.status} ${(await res.text()).slice(0, 100)}`);
  return ((await res.json()) as { matches?: FdMatch[] }).matches ?? [];
}
export const historyEnabled = () => Boolean(key("FOOTBALL_DATA_KEY"));

/** A league's clubs with their colours ("Red / White"), from football-data.org (free, 1 call). */
async function fdTeams(code: string): Promise<{ name: string; shortName?: string; clubColors?: string | null }[]> {
  const res = await fetch(`${FD_API()}/v4/competitions/${code}/teams`, { headers: { "X-Auth-Token": key("FOOTBALL_DATA_KEY") }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`football-data.org teams ${code}: ${res.status}`);
  return ((await res.json()) as { teams?: { name: string; shortName?: string; clubColors?: string | null }[] }).teams ?? [];
}
export type ClubColours = { at: Record<string, string>; teams: Record<string, string> };
/** Club colours we have stored: team name (and short name) → "Red / White". */
export async function clubColours(): Promise<ClubColours> {
  const row = await get<{ value: string }>("settings", "clubColours").catch(() => null);
  try {
    const v = row ? (JSON.parse(row.value) as Partial<ClubColours>) : {};
    return { at: { ...v.at }, teams: { ...v.teams } };
  } catch {
    return { at: {}, teams: {} };
  }
}
/** Refresh one league's club colours when they are 14+ days old (one call per run, so the free rate limit is never hit). */
async function refreshClubColours(now: number): Promise<string | null> {
  const cc = await clubColours();
  const lg = FREE_LEAGUES.find((l) => !cc.at[l.fd] || now - Date.parse(cc.at[l.fd]!) > 14 * 86_400_000);
  if (!lg) return null;
  const teams = await fdTeams(lg.fd);
  for (const t of teams) {
    if (!t.clubColors) continue;
    cc.teams[t.name] = t.clubColors;
    if (t.shortName) cc.teams[t.shortName] = t.clubColors;
  }
  cc.at[lg.fd] = new Date(now).toISOString();
  const value = JSON.stringify(cc);
  if (await get("settings", "clubColours")) await update("settings", "clubColours", { value, updated_at: nowIso() });
  else await create("settings", "clubColours", { value, updated_by: null, updated_at: nowIso() });
  return `club colours for ${lg.name}`;
}

/**
 * The bookmakers asked for (one call, the same credits as one region): Pinnacle and the three exchanges, whose prices are the most
 * accurate there are (low margins, sharp customers), plus six UK high-street books for breadth.
 */
export const ODDS_BOOKMAKERS = "pinnacle,betfair_ex_uk,matchbook,smarkets,williamhill,paddypower,betfred,skybet,ladbrokes_uk,unibet_uk";
/** How much each bookmaker counts in the consensus; everyone else counts 1. */
const SHARP_WEIGHT: Record<string, number> = { pinnacle: 4, betfair_ex_uk: 3, matchbook: 2, smarkets: 2 };

/**
 * Prices (x100) that carry overround `B` (sum of 1/price) and that Shin's method turns back into exactly the chances `p`: the
 * inverse of shinChances, q_i = S·√((1−z)p_i² + z·p_i) with S = Σ√(…) and S² = B. So the engine, which removes margins with Shin,
 * reads back the sharp chances, while the sportsbook keeps its margin, loaded on the outsiders the way bookmakers load it.
 */
export function shinPrices(p: number[], B: number): number[] {
  const s = (z: number) => p.reduce((a, x) => a + Math.sqrt((1 - z) * x * x + z * x), 0);
  if (!(B > 1)) return p.map((x) => Math.max(101, Math.round(100 / x)));
  let lo = 0, hi = 0.5;
  if (s(hi) ** 2 < B) return p.map((x) => Math.max(101, Math.round(100 / (x * B)))); // more margin than Shin can carry: spread evenly
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (s(mid) ** 2 < B) lo = mid;
    else hi = mid;
  }
  const z = (lo + hi) / 2, S = s(z);
  return p.map((x) => Math.max(101, Math.round(100 / (S * Math.sqrt((1 - z) * x * x + z * x)))));
}

/**
 * One market's consensus: each bookmaker's margin is removed (Shin), their chances are averaged with the sharp books counting
 * most, and prices are rebuilt with overround `B` (default: the average margin of the books that quoted, as the old plain average
 * of prices roughly had). Quotes with impossible margins (under 1% below fair, or over 25%) are left out: an exchange with stale
 * offers, or a typo. Returns {} unless at least one bookmaker priced every outcome.
 */
export function sharpConsensus(keys: string[], quotes: { book: string; prices: number[] }[], B?: number): Record<string, number> {
  const good = quotes
    .filter((q) => q.prices.length === keys.length && q.prices.every((x) => x > 1))
    .map((q) => ({ ...q, sum: q.prices.reduce((a, x) => a + 1 / x, 0) }))
    .filter((q) => q.sum >= 0.99 && q.sum <= 1.25);
  if (!good.length) return {};
  const fair = keys.map(() => 0);
  let w = 0;
  for (const q of good) {
    const wt = SHARP_WEIGHT[q.book] ?? 1;
    shinChances(q.prices).forEach((x, i) => (fair[i]! += wt * x));
    w += wt;
  }
  const p = fair.map((x) => x / w);
  const prices = shinPrices(p, B ?? good.reduce((a, q) => a + q.sum, 0) / good.length);
  return Object.fromEntries(keys.map((k, i) => [k, prices[i]!]));
}

/** Each bookmaker's prices for the given outcome names of one market (in `names` order), skipping books that miss one. */
function quotesFor(e: OddsEvent, market: string, names: string[], point?: number | null): { book: string; prices: number[] }[] {
  const out: { book: string; prices: number[] }[] = [];
  for (const b of e.bookmakers) {
    const m = b.markets.find((x) => x.key === market);
    if (!m) continue;
    const outs = m.outcomes.filter((o) => point == null || o.point === point);
    // A three-way price list in a two-way market (a draw offered) isn't the same bet: leave that book out.
    if (market === "h2h" && outs.length !== names.length) continue;
    const prices = names.map((n) => outs.find((o) => o.name === n)?.price ?? 0);
    if (prices.every((x) => x > 1)) out.push({ book: b.key ?? "", prices });
  }
  return out;
}

/**
 * Football: match result and over/under 2.5 (x100), from the sharp-weighted consensus. `overround` sets the margin of our prices
 * (e.g. 1.08 for 8%); without it they keep the bookmakers' average margin.
 */
export function consensus(e: OddsEvent, overround?: number): Record<string, number> {
  const out = sharpConsensus(["1x2:home", "1x2:draw", "1x2:away"], quotesFor(e, "h2h", [e.home_team, "Draw", e.away_team]), overround);
  // A market goes in only when every outcome of it has a price.
  if (!out["1x2:home"]) return {};
  return { ...out, ...sharpConsensus(["ou25:over", "ou25:under"], quotesFor(e, "totals", ["Over", "Under"], 2.5), overround) };
}

/**
 * Two-way sports (basketball, ice hockey, American football, tennis, MMA, boxing): the winner as "ml" (books that offer a draw
 * are left out of it) and the most-quoted half-point total as an over/under line. Sharp-weighted consensus, as for football.
 */
export function consensusTwoWay(e: OddsEvent, overround?: number): Record<string, number> {
  const points = new Map<number, number>();
  for (const b of e.bookmakers) for (const m of b.markets) if (m.key === "totals") for (const o of m.outcomes) if (o.point != null && Math.round(o.point * 10) % 10 === 5) points.set(o.point, (points.get(o.point) ?? 0) + 1);
  const line = [...points.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const out = sharpConsensus(["ml:home", "ml:away"], quotesFor(e, "h2h", [e.home_team, e.away_team]), overround);
  if (!out["ml:home"]) return {};
  if (line == null) return out;
  const ouKey = `ou${Math.round(line * 10)}`;
  return { ...out, ...sharpConsensus([`${ouKey}:over`, `${ouKey}:under`], quotesFor(e, "totals", ["Over", "Under"], line), overround) };
}

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const lagosDay = (t: number) => new Date(t + HOUR).toISOString().slice(0, 10);

/** One sync: results first (free), then today's odds for leagues that play in the next 36 hours (once a day each). */
export async function syncFreeFeed(opts: { audit?: AuditFn; now?: number; force?: boolean } = {}): Promise<{ ran: boolean; summary: string; error?: string }> {
  if (!freeFeedEnabled()) return { ran: false, summary: "Free feed is off (ODDS_API_KEY and FOOTBALL_DATA_KEY needed)." };
  const now = opts.now ?? Date.now();
  const st = await freeFeedState();
  if (!opts.force && st.lastRun && now - Date.parse(st.lastRun) < 20 * 60_000) return { ran: false, summary: "Synced recently." };
  let release: () => Promise<void>;
  try {
    release = await acquireLock("freefeed", 0);
  } catch {
    return { ran: false, summary: "Already running." };
  }
  const notes: string[] = [];
  let error: string | null = null;
  try {
    if (oddsApiOn()) st.credits = (await oddsCreditsNow().catch(() => null)) ?? st.credits;
    // 1. Results and call-offs for our free-feed fixtures that have kicked off.
    const mine = (await listAll<FixtureRow & { ext_id: string | null }>("fixtures", [Q.equal("status", ["open", "closed"]), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(500)]))
      // Ours, and (while the paid feed is off) matches the paid feed imported before it stopped, so their bets still settle.
      .filter((f) => f.ext_id?.startsWith(EXT) || (!process.env.SPORTS_FEED_KEY && f.ext_id?.startsWith("apif:")));
    // Tips-only leagues get their results from the free files (below), days later: none of the rules for other leagues apply to them.
    const extra = mine.filter((f) => isExtraFixture(f));
    const regular = mine.filter((f) => !isExtraFixture(f));
    const fd = await fdMatches(day(now - 3 * 86_400_000), day(now + 2 * 86_400_000));
    let settled = 0, voided = 0;
    const calledOff: string[] = [];
    const byDay = new Map<string, FdMatch[] | null>();
    let lookups = 0;
    const extraLeagues = oddsApiOn() ? await oddsLeagues() : [];
    const oddsNames = new Set(extraLeagues.map((l) => l.name));
    // Odds-only leagues (NBA, tennis, fights...) take their results from the scores endpoint below, not football-data.
    for (const f of regular.filter((x) => !(x.ext_id?.startsWith(EXT) && oddsNames.has(x.league)))) {
      const ko = Date.parse(f.starts_at);
      let m = findFdMatch(f, fd);
      if (!m && now - ko > 3 * 86_400_000) {
        // Older than the usual window: look on the match's own date first (a few lookups per run, kept to the free rate limit).
        const key = day(ko);
        if (!byDay.has(key) && lookups < 4) {
          lookups++;
          byDay.set(key, await fdMatches(day(ko - 86_400_000), day(ko + 86_400_000)).catch(() => null));
        }
        if (!byDay.has(key)) continue; // not looked up yet: next run
        const old = byDay.get(key);
        m = old ? findFdMatch(f, old) : undefined;
        if (!m) {
          // No result anywhere (and none on its own date): call it off so stakes go back (never waits on manual input).
          if (old) {
            const r = await voidFixture(f.$id, opts.audit);
            if (r.ok) { voided++; calledOff.push(`${f.home} v ${f.away} (${f.league})`); }
          }
          continue;
        }
      }
      if (!m) continue;
      if (m.status === "FINISHED" && m.score.fullTime.home != null && m.score.fullTime.away != null) {
        const ht = m.score.halfTime?.home != null && m.score.halfTime.away != null ? { home: m.score.halfTime.home, away: m.score.halfTime.away } : null;
        const r = await settleFixture(f.$id, m.score.fullTime.home, m.score.fullTime.away, opts.audit, ht, true);
        if (r.ok) settled++;
      } else if (["POSTPONED", "CANCELLED", "SUSPENDED", "AWARDED"].includes(m.status) && now - ko > 6 * HOUR) {
        const r = await voidFixture(f.$id, opts.audit);
        if (r.ok) { voided++; calledOff.push(`${f.home} v ${f.away} (${f.league})`); }
      }
    }
    // Odds-only leagues: results from The Odds API scores, matched by event id, only while a match of theirs waits (2.5 h after
    // kick-off, up to 3 days), and at most every 3 hours per league.
    st.scoresAt ??= {};
    for (const lg of extraLeagues.filter((x) => x.scores)) {
      const waiting = regular.filter((f) => f.league === lg.name && f.ext_id?.startsWith(EXT) && now - Date.parse(f.starts_at) > 2.5 * HOUR && now - Date.parse(f.starts_at) < 3 * 86_400_000);
      if (!waiting.length) continue;
      if (st.scoresAt[lg.odds] && now - Date.parse(st.scoresAt[lg.odds]!) < 3 * HOUR) continue;
      // Results come first: they may use the credits kept back from odds (a results call costs 2).
      if (st.credits !== null && st.credits < 2) break;
      // One league's results failing (an ended tournament the feed no longer serves) mustn't stop the others or the call-offs below.
      st.scoresAt[lg.odds] = new Date(now).toISOString();
      const got = await oddsScores(lg.odds).catch(() => null);
      if (!got) continue;
      const { scores, credits: left } = got;
      st.credits = left ?? st.credits;
      for (const f of waiting) {
        const sc = scores.find((x) => `${EXT}${x.id}` === f.ext_id);
        if (!sc?.completed || !sc.scores) continue;
        const h = Number(sc.scores.find((x) => x.name === sc.home_team)?.score), a = Number(sc.scores.find((x) => x.name === sc.away_team)?.score);
        if (!Number.isInteger(h) || !Number.isInteger(a)) continue;
        const r = await settleFixture(f.$id, h, a, opts.audit, null, true);
        if (r.ok) settled++;
      }
      // A league whose results list leaves out its own played matches (ATP Paris Masters, Nov 2026: only upcoming events, never a
      // finished one) can never settle a bet. Two of its matches 6 h past the start and missing from the list mark it for 7 days.
      st.noScores ??= {};
      const old = waiting.filter((f) => now - Date.parse(f.starts_at) > 6 * HOUR);
      if (scores.some((x) => x.completed)) delete st.noScores[lg.odds];
      else if (old.length >= 2 && !old.some((f) => scores.some((x) => `${EXT}${x.id}` === f.ext_id))) st.noScores[lg.odds] = new Date(now).toISOString();
    }
    // A marked league is taken off: every open match of it (played or not) is called off with stakes back, and no new ones are listed.
    const noScore = extraLeagues.filter((l) => noResultsFeed(st, l.odds, now));
    if (noScore.length) {
      const off = await listAll<FixtureRow & { ext_id: string | null }>("fixtures", [Q.equal("league", noScore.map((l) => l.name)), Q.equal("status", ["open", "closed"]), Q.limit(500)]);
      for (const f of off.filter((x) => x.ext_id?.startsWith(EXT))) {
        const r = await voidFixture(f.$id, opts.audit);
        if (r.ok) { voided++; calledOff.push(`${f.home} v ${f.away} (${f.league}, the feed gives no results for it)`); }
      }
    }
    // No result 3 days after the start (the feed never reported one, or the event was called off): void it, stakes back.
    for (const f of regular.filter((x) => x.ext_id?.startsWith(EXT) && oddsNames.has(x.league) && now - Date.parse(x.starts_at) > 3 * 86_400_000)) {
      const r = await voidFixture(f.$id, opts.audit);
      if (r.ok) { voided++; calledOff.push(`${f.home} v ${f.away} (${f.league})`); }
    }
    // Tips-only leagues: the result from the same free source (same team names), once it's published.
    for (const f of extra.filter((x) => now - Date.parse(x.starts_at) > 2.5 * HOUR)) {
      const ko = Date.parse(f.starts_at);
      const div = f.ext_id!.split(":")[2] ?? "";
      const row = (await extraResults(div, now)).find((r) => r.home === f.home && r.away === f.away && Math.abs(Date.parse(r.date) - ko) < 2 * 86_400_000);
      if (row) {
        if ((await settleFixture(f.$id, row.fh, row.fa, opts.audit, row.ht, true)).ok) settled++;
      } else if (now - ko > EXTRA_RESULT_DAYS * 86_400_000) {
        const r = await voidFixture(f.$id, opts.audit);
        if (r.ok) { voided++; calledOff.push(`${f.home} v ${f.away} (${f.league})`); }
      }
    }
    // One Telegram message for the run's called-off matches (each cancellation is still in the activity log, just not one alert each).
    if (calledOff.length) {
      const list = calledOff.slice(0, 30).map((x) => `• ${x}`).join("\n") + (calledOff.length > 30 ? `\n…and ${calledOff.length - 30} more` : "");
      // Loaded when needed: telegram.ts uses Next.js server helpers, which plain Node scripts importing this file can't load.
      void import("./telegram.ts")
        .then((t) => t.alertAdmins(`Data feed: ${calledOff.length} match${calledOff.length === 1 ? "" : "es"} called off (stakes returned)`, `No result came from the feed, so any bets were refunded:\n${list}`))
        .catch(() => {});
    }
    if (settled || voided) notes.push(`${settled} result${settled === 1 ? "" : "s"} in${voided ? `, ${voided} called off` : ""}`);

    // 2. Odds: once a day per league with matches in the next 36 hours, while credits last.
    const soon = new Set(fd.filter((x) => { const t = Date.parse(x.utcDate); return t > now && t < now + 36 * HOUR && ["SCHEDULED", "TIMED"].includes(x.status); }).map((x) => x.competition?.code));
    const today = lagosDay(now);
    let credits = st.credits;
    let added = 0;
    const existing = new Set((await listAll<{ ext_id: string | null }>("fixtures", [Q.gt("starts_at", new Date(now - 6 * HOUR).toISOString()), Q.limit(2000)])).map((f) => f.ext_id).filter(Boolean));
    // Odds-only leagues play soon? Their free events list says (no credits).
    const oddsOnlySoon = new Set<string>();
    const eventsOf = new Map<string, Awaited<ReturnType<typeof oddsEvents>>>();
    for (const lg of extraLeagues) {
      if (lg.offer === false || noResultsFeed(st, lg.odds, now) || (lg.minCredits && (st.credits ?? 0) < lg.minCredits) || st.oddsDay[lg.odds] === today) continue;
      const ev = await oddsEvents(lg.odds).catch(() => []);
      eventsOf.set(lg.odds, ev);
      if (ev.some((e) => { const t = Date.parse(e.commence_time); return t > now && t < now + 36 * HOUR; })) oddsOnlySoon.add(lg.odds);
    }
    // The margin keeps itself in line with how members do on our own prices (once a day).
    if (st.marginDay !== today) {
      st.marginDay = today;
      const tuned = await tuneMargin(now).catch(() => null);
      if (tuned) notes.push(tuned);
    }
    // The model's leagues: priced from the market for free (football-data.co.uk's fixtures file, freeodds.ts). On the live record the
    // bookmakers' chances are clearly more accurate than our model's (prediction report), so tips and the engine get the better
    // numbers, while our prices keep the margin set in Admin. A match the file doesn't list yet waits (it is updated before every
    // round); only inside 20 hours of kick-off does our own model price it instead. None of this spends odds credits.
    const margin = await ownMargin();
    const freeRows = await freeOddsRows(now);
    const own = new Set<string>();
    if (margin > 0 || freeRows.length) {
      const { MODEL_LEAGUES, modelGoals, modelConfidence } = await import("./engine.ts");
      // Leagues the free odds file covers are priced here; the others (Brazil) go to The Odds API while it's on.
      for (const l of MODEL_LEAGUES) if (FDCUK_DIV[l.fd] || !oddsApiOn()) own.add(l.fd);
      const open = await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now).toISOString()), Q.limit(1000)]);
      for (const m of fd) {
        const lg = MODEL_LEAGUES.find((l) => l.fd === m.competition?.code);
        const ko = Date.parse(m.utcDate);
        if (lg && !own.has(lg.fd)) continue;
        if (!lg || !["SCHEDULED", "TIMED"].includes(m.status) || ko < now + 15 * 60_000 || ko > now + 48 * HOUR || existing.has(`${EXT}fd${m.id}`)) continue;
        // Already on offer (e.g. priced by bookmakers before): leave it.
        if (open.some((f) => findFdMatch(f, [m]))) continue;
        let odds = freeOddsFor(freeRows, lg.fd, m.utcDate, [m.homeTeam.name, m.homeTeam.shortName ?? ""], [m.awayTeam.name, m.awayTeam.shortName ?? ""], margin > 0 ? 1 + margin / 100 : undefined);
        let by: string | undefined;
        if (!odds["1x2:home"]) {
          if (margin <= 0 || ko > now + 20 * HOUR) continue;
          // Only teams the model knows well enough: both with 6+ recent league games.
          const conf = await modelConfidence(lg.name, m.homeTeam.name, m.awayTeam.name, ko).catch(() => null);
          if (!conf || conf.games < 6) continue;
          const g = await modelGoals(lg.name, m.homeTeam.name, m.awayTeam.name, ko).catch(() => null);
          if (!g) continue;
          odds = ownFootballPrices(g, margin);
          by = OWN_BY;
        }
        if (!odds["1x2:home"]) continue;
        try {
          await createFixture({ sport: "Football", league: lg.name, home: m.homeTeam.shortName || m.homeTeam.name, away: m.awayTeam.shortName || m.awayTeam.name, startsAt: new Date(ko).toISOString(), odds, extId: `${EXT}fd${m.id}`, createdBy: by }, opts.audit);
          existing.add(`${EXT}fd${m.id}`);
          added++;
        } catch (err) {
          console.error("[free feed] couldn't add", m.homeTeam.name, "v", m.awayTeam.name, err instanceof Error ? err.message : err);
        }
      }
    }
    // Tips-only leagues from the free file (no credits): betting closed, AI free tips only. A paid plan lists these leagues properly instead.
    if ((st.credits ?? 0) < PAID_PLAN_CREDITS) {
      for (const r of freeRows) {
        const name = EXTRA_LEAGUES[r.div];
        const ko = name ? ukKickoff(r.date, r.time) : null;
        if (!name || ko === null || ko < now + 15 * 60_000 || ko > now + 48 * HOUR || existing.has(extraExtId(r))) continue;
        const odds = extraPrices(r, margin > 0 ? 1 + margin / 100 : undefined);
        if (!odds["1x2:home"]) continue;
        try {
          await createFixture({ sport: "Football", league: name, home: r.home, away: r.away, startsAt: new Date(ko).toISOString(), odds, extId: extraExtId(r), createdBy: OWN_BY, closed: true }, opts.audit);
          existing.add(extraExtId(r));
          added++;
        } catch (err) {
          console.error("[free feed] couldn't add", r.home, "v", r.away, err instanceof Error ? err.message : err);
        }
      }
    }
    // Our own winner odds for basketball, hockey, NFL and tennis (Elo on our settled results): a league whose upcoming matches
    // are all priced this way needs no paid odds call today.
    if (margin > 0) {
      let elo: Map<string, EloTable> | null = null;
      for (const lg of extraLeagues.filter((l) => ELO_SPORTS[l.sport] && oddsOnlySoon.has(l.odds))) {
        if (!elo) {
          forgetElo();
          elo = await eloTables(now);
        }
        let missing = 0;
        for (const e of eventsOf.get(lg.odds) ?? []) {
          const ko = Date.parse(e.commence_time);
          if (ko < now + 15 * 60_000 || ko > now + 48 * HOUR || existing.has(`${EXT}${e.id}`)) continue;
          const p = eloChance(elo, lg.sport, lg.name, e.home_team, e.away_team);
          const odds = p === null ? {} : eloPrices(p, margin);
          if (!odds["ml:home"]) {
            missing++;
            continue;
          }
          try {
            await createFixture({ sport: lg.sport, league: lg.name, home: e.home_team, away: e.away_team, startsAt: new Date(ko).toISOString(), odds, extId: `${EXT}${e.id}`, createdBy: OWN_BY }, opts.audit);
            existing.add(`${EXT}${e.id}`);
            added++;
          } catch (err) {
            missing++;
            console.error("[free feed] couldn't add", e.home_team, "v", e.away_team, err instanceof Error ? err.message : err);
          }
        }
        if (!missing) {
          st.oddsDay[lg.odds] = today;
          oddsOnlySoon.delete(lg.odds);
        }
      }
    }
    const leagues: { odds: string; name: string; sport?: string; markets?: string }[] = oddsApiOn()
      ? [...FREE_LEAGUES.filter((lg) => soon.has(lg.fd) && !own.has(lg.fd)), ...extraLeagues.filter((lg) => oddsOnlySoon.has(lg.odds))]
      : [];
    for (const lg of leagues) {
      if (st.oddsDay[lg.odds] === today) continue;
      if (credits !== null && credits < Math.max(KEEP_CREDITS, RESERVE_PER_DAY * daysLeftInMonth(now))) {
        notes.push("odds credits kept for the rest of the month");
        break;
      }
      const { events, credits: left } = await oddsFor(lg.odds, lg.markets ?? "h2h,totals");
      credits = left ?? credits;
      st.oddsDay[lg.odds] = today;
      for (const e of events) {
        const ko = Date.parse(e.commence_time);
        if (ko < now + 15 * 60_000 || ko > now + 48 * HOUR || existing.has(`${EXT}${e.id}`)) continue;
        const sport = lg.sport ?? "Football";
        const odds = sport === "Football" ? consensus(e) : consensusTwoWay(e);
        if (!odds["1x2:home"] && !odds["ml:home"]) continue;
        try {
          await createFixture({ sport, league: lg.name, home: e.home_team, away: e.away_team, startsAt: new Date(ko).toISOString(), odds, extId: `${EXT}${e.id}`, noHalf: oddsNames.has(lg.name) }, opts.audit);
          existing.add(`${EXT}${e.id}`);
          added++;
        } catch (err) {
          console.error("[free feed] couldn't add", e.home_team, "v", e.away_team, err instanceof Error ? err.message : err);
        }
      }
    }
    if (added) notes.push(`${added} match${added === 1 ? "" : "es"} added`);
    const kits = await refreshClubColours(now).catch(() => null);
    if (kits) notes.push(kits);
    st.credits = credits;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    st.lastRun = new Date(now).toISOString();
    st.summary = notes.join(" · ") || "Nothing new.";
    st.error = error;
    await saveState(st).catch(() => {});
    await release().catch(() => {});
  }
  return error ? { ran: true, summary: st.summary, error } : { ran: true, summary: st.summary };
}

