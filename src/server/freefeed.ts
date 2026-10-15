/**
 * Free football feed (for AI Tips, match pages, Tipster Battle, Fantasy 5 while the paid feed is off):
 *  - The Odds API (the-odds-api.com, free plan: 500 credits a month): fixtures and match-result + over/under 2.5 prices, as the
 *    average of every UK bookmaker it lists. Each league is fetched at most once a day (2 credits), and only for leagues with
 *    matches in the next 36 hours, so a month stays well inside the free credits. Credits left are read from every answer and
 *    fetching stops near zero.
 *  - football-data.org (free plan): which leagues play soon, and full-time results, matched to our fixtures by team names and
 *    kick-off time; postponed or cancelled matches are voided.
 *  - Odds-only leagues (Europa League, Conference League: not on football-data.org's free plan): The Odds API's free events list
 *    says whether they play in the next 36 hours (0 credits), odds as above, and full-time results from its scores endpoint
 *    (2 credits, at most every 3 hours per league and only while one of their matches is waiting for a result), matched to our
 *    fixture exactly by its event id.
 * On when ODDS_API_KEY and FOOTBALL_DATA_KEY are both set. Imported fixtures carry ext_id "free:<odds event id>".
 * Results arrive after full time (no live scores on the free plans), so this feed is meant for tips and information; a betting
 * site taking real money should use a paid, licensed feed.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { acquireLock, create, get, listAll, nowIso, Q, update } from "./appwrite.ts";
import { createFixture, settleFixture, voidFixture, type AuditFn, type FixtureRow } from "./betting.ts";

const ODDS_API = () => (process.env.ODDS_API_URL || "https://api.the-odds-api.com").replace(/\/$/, "");
const FD_API = () => (process.env.FOOTBALL_DATA_URL || "https://api.football-data.org").replace(/\/$/, "");
/** Keys as pasted into Vercel, without stray spaces, line breaks or quote marks. */
const key = (name: "ODDS_API_KEY" | "FOOTBALL_DATA_KEY") => {
  const raw = (process.env[name] ?? "").trim().replace(/^["']|["']$/g, "").trim();
  // Both services' keys are 32 letters/digits. If a label came along in the paste ("API Token: 4786…"), keep just the key.
  return raw.match(/[A-Za-z0-9]{32}/)?.[0] ?? raw;
};
export const freeFeedEnabled = () => Boolean(key("ODDS_API_KEY") && key("FOOTBALL_DATA_KEY"));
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
];
/** Leagues with odds and results from The Odds API alone (football-data.org's free plan doesn't have them). */
export const ODDS_ONLY_LEAGUES: { odds: string; name: string }[] = [
  { odds: "soccer_uefa_europa_league", name: "Europa League" },
  { odds: "soccer_uefa_europa_conference_league", name: "Conference League" },
];
/** League names the paid feed (API-Football) used, for matching its old fixtures. */
export const PAID_NAMES: Record<string, string[]> = { CL: ["UEFA Champions League", "Champions League"], ELC: ["Championship"], PD: ["La Liga", "LaLiga"], DED: ["Eredivisie"], PPL: ["Primeira Liga", "Liga Portugal"] };
/** Stop fetching odds when fewer credits than this are left this month. */
const KEEP_CREDITS = 20;

type State = { lastRun: string | null; oddsDay: Record<string, string>; credits: number | null; summary: string; error: string | null; scoresAt?: Record<string, string> };
const EMPTY: State = { lastRun: null, oddsDay: {}, credits: null, summary: "", error: null, scoresAt: {} };
export async function freeFeedState(): Promise<State> {
  const r = await get<{ value: string }>("settings", "freeFeedState");
  try {
    return r ? { ...EMPTY, ...(JSON.parse(r.value) as State) } : EMPTY;
  } catch {
    return EMPTY;
  }
}
async function saveState(s: State) {
  const value = JSON.stringify(s);
  if (await get("settings", "freeFeedState")) await update("settings", "freeFeedState", { value, updated_at: nowIso() });
  else await create("settings", "freeFeedState", { value, updated_by: null, updated_at: nowIso() });
}

// ---------- team names ----------
const NOISE = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ss", "us", "club", "de", "the", "sv", "vfb", "vfl", "tsg", "rc", "rcd", "ud", "cd", "sd", "ca", "and", "calcio", "football", "hotspur", "albion", "1899", "1846", "1909", "1904", "1913", "04", "05", "07", "1", "fk", "sk", "bk"]);
const WORD: Record<string, string> = { munchen: "munich", internazionale: "inter", milano: "milan", lisboa: "lisbon", cp: "lisbon", hove: "", saint: "st" };
const ALIAS: Record<string, string> = { spurs: "tottenham", wolves: "wolverhampton", "man utd": "manchester united", "man united": "manchester united", "man city": "manchester city", inter: "internazionale", psg: "paris saint germain" };
export function teamKey(name: string): string[] {
  let n = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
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
type OddsEvent = { id: string; commence_time: string; home_team: string; away_team: string; bookmakers: { markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[] };
type OddsScore = { id: string; completed: boolean; home_team: string; away_team: string; scores: { name: string; score: string }[] | null };
/** Matches of one odds sport in the coming days, without prices: free (no credits). */
async function oddsEvents(sport: string): Promise<{ id: string; commence_time: string }[]> {
  const res = await fetch(`${ODDS_API()}/v4/sports/${sport}/events?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&dateFormat=iso`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`The Odds API events: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return (await res.json()) as { id: string; commence_time: string }[];
}
/** Results of the last 3 days for one odds sport (2 credits). */
async function oddsScores(sport: string): Promise<{ scores: OddsScore[]; credits: number | null }> {
  const res = await fetch(`${ODDS_API()}/v4/sports/${sport}/scores?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&daysFrom=3&dateFormat=iso`, { signal: AbortSignal.timeout(30_000) });
  const credits = Number(res.headers.get("x-requests-remaining") ?? NaN);
  if (!res.ok) throw new Error(`The Odds API scores: ${res.status} ${(await res.text()).slice(0, 120)}`);
  return { scores: (await res.json()) as OddsScore[], credits: Number.isFinite(credits) ? credits : null };
}
export type FdMatch = { id: number; utcDate: string; status: string; homeTeam: { name: string; shortName?: string }; awayTeam: { name: string; shortName?: string }; score: { fullTime: { home: number | null; away: number | null }; halfTime?: { home: number | null; away: number | null } }; competition?: { code: string } };

async function oddsFor(sport: string): Promise<{ events: OddsEvent[]; credits: number | null }> {
  const url = `${ODDS_API()}/v4/sports/${sport}/odds?apiKey=${encodeURIComponent(key("ODDS_API_KEY"))}&regions=uk&markets=h2h,totals&oddsFormat=decimal&dateFormat=iso`;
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
    // Show just enough of the key to compare it with the one in Vercel (never the whole key).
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

/** Average decimal price of each outcome across bookmakers (x100), for the result market and the 2.5 goals line. */
export function consensus(e: OddsEvent): Record<string, number> {
  const sums: Record<string, number[]> = {};
  const add = (k: string, p: number) => (sums[k] ??= []).push(p);
  for (const b of e.bookmakers) {
    for (const m of b.markets) {
      if (m.key === "h2h") {
        for (const o of m.outcomes) add(o.name === e.home_team ? "1x2:home" : o.name === e.away_team ? "1x2:away" : o.name === "Draw" ? "1x2:draw" : "", o.price);
      } else if (m.key === "totals") {
        for (const o of m.outcomes) if (o.point === 2.5) add(o.name === "Over" ? "ou25:over" : o.name === "Under" ? "ou25:under" : "", o.price);
      }
    }
  }
  delete sums[""];
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(sums)) if (v.length) out[k] = Math.max(101, Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100));
  // A market goes in only when every outcome of it has a price.
  if (!out["1x2:home"] || !out["1x2:draw"] || !out["1x2:away"]) return {};
  if (!out["ou25:over"] || !out["ou25:under"]) {
    delete out["ou25:over"];
    delete out["ou25:under"];
  }
  return out;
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
    // 1. Results and call-offs for our free-feed fixtures that have kicked off.
    const mine = (await listAll<FixtureRow & { ext_id: string | null }>("fixtures", [Q.equal("status", ["open", "closed"]), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(500)]))
      // Ours, and (while the paid feed is off) matches the paid feed imported before it stopped, so their bets still settle.
      .filter((f) => f.ext_id?.startsWith(EXT) || (!process.env.SPORTS_FEED_KEY && f.ext_id?.startsWith("apif:")));
    const fd = await fdMatches(day(now - 3 * 86_400_000), day(now + 2 * 86_400_000));
    let settled = 0, voided = 0;
    for (const f of mine) {
      const ko = Date.parse(f.starts_at);
      const m = findFdMatch(f, fd);
      if (!m) {
        // Not found two days after kick-off: leave it for an admin (Auto-repair warns about old matches without results).
        continue;
      }
      if (m.status === "FINISHED" && m.score.fullTime.home != null && m.score.fullTime.away != null) {
        const ht = m.score.halfTime?.home != null && m.score.halfTime.away != null ? { home: m.score.halfTime.home, away: m.score.halfTime.away } : null;
        const r = await settleFixture(f.$id, m.score.fullTime.home, m.score.fullTime.away, opts.audit, ht);
        if (r.ok) settled++;
      } else if (["POSTPONED", "CANCELLED", "SUSPENDED", "AWARDED"].includes(m.status) && now - ko > 6 * HOUR) {
        const r = await voidFixture(f.$id, opts.audit);
        if (r.ok) voided++;
      }
    }
    // Odds-only leagues: results from The Odds API scores, matched by event id, only while a match of theirs waits (2.5 h after
    // kick-off, up to 3 days), and at most every 3 hours per league.
    st.scoresAt ??= {};
    for (const lg of ODDS_ONLY_LEAGUES) {
      const waiting = mine.filter((f) => f.league === lg.name && f.ext_id?.startsWith(EXT) && now - Date.parse(f.starts_at) > 2.5 * HOUR && now - Date.parse(f.starts_at) < 3 * 86_400_000);
      if (!waiting.length) continue;
      if (st.scoresAt[lg.odds] && now - Date.parse(st.scoresAt[lg.odds]!) < 3 * HOUR) continue;
      if (st.credits !== null && st.credits < KEEP_CREDITS) break;
      const { scores, credits: left } = await oddsScores(lg.odds);
      st.credits = left ?? st.credits;
      st.scoresAt[lg.odds] = new Date(now).toISOString();
      for (const f of waiting) {
        const sc = scores.find((x) => `${EXT}${x.id}` === f.ext_id);
        if (!sc?.completed || !sc.scores) continue;
        const h = Number(sc.scores.find((x) => x.name === sc.home_team)?.score), a = Number(sc.scores.find((x) => x.name === sc.away_team)?.score);
        if (!Number.isInteger(h) || !Number.isInteger(a)) continue;
        const r = await settleFixture(f.$id, h, a, opts.audit, null);
        if (r.ok) settled++;
      }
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
    for (const lg of ODDS_ONLY_LEAGUES) {
      if (st.oddsDay[lg.odds] === today) continue;
      const ev = await oddsEvents(lg.odds).catch(() => []);
      if (ev.some((e) => { const t = Date.parse(e.commence_time); return t > now && t < now + 36 * HOUR; })) oddsOnlySoon.add(lg.odds);
    }
    const leagues = [...FREE_LEAGUES.filter((lg) => soon.has(lg.fd)), ...ODDS_ONLY_LEAGUES.filter((lg) => oddsOnlySoon.has(lg.odds))];
    for (const lg of leagues) {
      if (st.oddsDay[lg.odds] === today) continue;
      if (credits !== null && credits < KEEP_CREDITS) {
        notes.push("free odds credits nearly used up this month");
        break;
      }
      const { events, credits: left } = await oddsFor(lg.odds);
      credits = left ?? credits;
      st.oddsDay[lg.odds] = today;
      for (const e of events) {
        const ko = Date.parse(e.commence_time);
        if (ko < now + 15 * 60_000 || ko > now + 48 * HOUR || existing.has(`${EXT}${e.id}`)) continue;
        const odds = consensus(e);
        if (!odds["1x2:home"]) continue;
        try {
          await createFixture({ sport: "Football", league: lg.name, home: e.home_team, away: e.away_team, startsAt: new Date(ko).toISOString(), odds, extId: `${EXT}${e.id}` }, opts.audit);
          existing.add(`${EXT}${e.id}`);
          added++;
        } catch (err) {
          console.error("[free feed] couldn't add", e.home_team, "v", e.away_team, err instanceof Error ? err.message : err);
        }
      }
    }
    if (added) notes.push(`${added} match${added === 1 ? "" : "es"} added`);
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

