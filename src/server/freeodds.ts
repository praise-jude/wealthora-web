/**
 * Our free odds feed for football: football-data.co.uk's fixtures file (football-data.co.uk/fixtures.csv), free and without a
 * key. Before every round it lists the coming matches of 22 European leagues with prices from Betfair Exchange, Bet365, Bet&Win,
 * Paddy Power, Sky Bet, BetVictor and Betfred, and over/under 2.5 from Betfair Exchange and Bet365.
 *
 * The prices go through the same sharp-weighted consensus as The Odds API (sharpConsensus: margins removed with Shin's method,
 * the exchange counting most), so the model leagues are priced from the market without spending a single odds credit. Our prices
 * carry the margin set in Admin. These matches are bookmaker-priced, so they are never resold through the Odds Feed API.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash } from "node:crypto";
import { sameTeam, sharpConsensus } from "./freefeed.ts";

const URL_ = () => process.env.FREE_ODDS_URL || "https://football-data.co.uk/fixtures.csv";

/** football-data.org competition code → the file's division code (the leagues our results feed settles). */
export const FDCUK_DIV: Record<string, string> = { PL: "E0", ELC: "E1", PD: "SP1", SA: "I1", BL1: "D1", FL1: "F1", DED: "N1", PPL: "P1" };

/** The file's short team names, spelled out so they match football-data.org's. */
const NAMES: Record<string, string> = {
  "Nott'm Forest": "Nottingham Forest", "Man United": "Manchester United", "Man City": "Manchester City", "Sheffield Weds": "Sheffield Wednesday",
  "Sheffield United": "Sheffield United", QPR: "Queens Park Rangers", "West Brom": "West Bromwich", "Ath Madrid": "Atletico Madrid",
  "Ath Bilbao": "Athletic Bilbao", Espanol: "Espanyol", Sociedad: "Real Sociedad", Betis: "Real Betis", Celta: "Celta Vigo", Vallecano: "Rayo Vallecano",
  "La Coruna": "Deportivo La Coruna", "Sp Gijon": "Sporting Gijon", "Ein Frankfurt": "Eintracht Frankfurt", "M'gladbach": "Monchengladbach",
  "FC Koln": "Koln", "Paris SG": "Paris Saint Germain", Rennes: "Stade Rennais", Nijmegen: "NEC", "For Sittard": "Fortuna Sittard",
  "Sp Lisbon": "Sporting", "Sp Braga": "Braga", Guimaraes: "Vitoria Guimaraes", "Inter": "Internazionale",
};

export type FreeOddsRow = { div: string; date: string; time?: string; home: string; away: string; h2h: { book: string; prices: number[] }[]; ou: { book: string; prices: number[] }[] };

/** One CSV line into fields (the file has no quoted commas, but quotes are stripped in case). */
const fields = (line: string) => line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
const num = (v: string | undefined) => (v && Number(v) > 1 ? Number(v) : 0);

/** Parse the fixtures file. Bookmakers are keyed so the exchange gets the sharp weight in sharpConsensus. */
export function parseFreeOdds(csv: string): FreeOddsRow[] {
  const lines = csv.replace(/^﻿/, "").trim().split(/\r?\n/);
  const head = fields(lines[0] ?? "");
  const at = (r: string[], k: string) => r[head.indexOf(k)];
  const books: [string, string][] = [["BFE", "betfair_ex_uk"], ["B365", "bet365"], ["BW", "betandwin"], ["PP", "paddypower"], ["SKB", "skybet"], ["BV", "betvictor"], ["BFD", "betfred"]];
  return lines.slice(1).flatMap((line) => {
    const r = fields(line);
    const [d, m, y] = (at(r, "Date") ?? "").split("/");
    if (!d || !m || !y) return [];
    const h2h = books.map(([c, book]) => ({ book, prices: [num(at(r, `${c}H`)), num(at(r, `${c}D`)), num(at(r, `${c}A`))] })).filter((q) => q.prices.every((x) => x > 1));
    const ou = [["BFE", "betfair_ex_uk"], ["B365", "bet365"]].map(([c, book]) => ({ book: book!, prices: [num(at(r, `${c}>2.5`)), num(at(r, `${c}<2.5`))] })).filter((q) => q.prices.every((x) => x > 1));
    return [{ div: at(r, "Div") ?? "", date: `${y.length === 2 ? `20${y}` : y}-${m}-${d}`, time: at(r, "Time") ?? "", home: at(r, "HomeTeam") ?? "", away: at(r, "AwayTeam") ?? "", h2h, ou }];
  });
}

let cache: { at: number; rows: FreeOddsRow[] } | null = null;
/** The fixtures file, read at most once an hour. Empty (never throws) if the site can't be reached. */
export async function freeOddsRows(now = Date.now()): Promise<FreeOddsRow[]> {
  if (cache && now - cache.at < 3_600_000) return cache.rows;
  try {
    const res = await fetch(URL_(), { headers: { "User-Agent": "WealthoraBet/1.0 (+https://www.wealthorabet.com)" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`football-data.co.uk ${res.status}`);
    cache = { at: now, rows: parseFreeOdds(await res.text()) };
  } catch (e) {
    console.error("[free odds]", e instanceof Error ? e.message : e);
    if (!cache) return [];
  }
  return cache.rows;
}

const spelled = (n: string) => NAMES[n] ?? n;

/**
 * Tips-only leagues: more football for quiet days, all from this free file: fixtures, kick-off times and bookmaker odds. Their results
 * come only from the same site's season files, 3–6 days after the match, so nobody can stake money on them (the fixtures are created
 * "closed"), AI free tips use them, and they wait up to EXTRA_RESULT_DAYS for a result. ext_id "free:csv:<div>:<hash>".
 */
export const EXTRA_LEAGUES: Record<string, string> = {
  B1: "Belgian Pro League", T1: "Turkish Süper Lig", G1: "Greek Super League", SC0: "Scottish Premiership", SC1: "Scottish Championship",
  E2: "League One (England)", E3: "League Two (England)", EC: "National League (England)", D2: "2. Bundesliga", I2: "Serie B", SP2: "La Liga 2", F2: "Ligue 2",
};
export const EXTRA_RESULT_DAYS = 12;
export const isExtraFixture = (f: { ext_id?: string | null }) => Boolean(f.ext_id?.startsWith("free:csv:"));
export const extraExtId = (r: FreeOddsRow) => `free:csv:${r.div}:${createHash("sha1").update(`${r.date}|${r.home}|${r.away}`).digest("hex").slice(0, 16)}`;

/** Kick-off (ms) from the file's date and UK time. Null when the file has no time. */
export function ukKickoff(date: string, time: string | undefined): number | null {
  if (!time || !/^\d{1,2}:\d{2}$/.test(time)) return null;
  const asUtc = Date.parse(`${date}T${time.padStart(5, "0")}:00Z`);
  if (!Number.isFinite(asUtc)) return null;
  const ukHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", hourCycle: "h23" }).format(asUtc));
  return ukHour === new Date(asUtc).getUTCHours() ? asUtc : asUtc - 3_600_000; // British Summer Time is an hour ahead of UTC
}

/** Prices (x100) for a tips-only league's row. */
export function extraPrices(r: FreeOddsRow, overround?: number): Record<string, number> {
  const result = sharpConsensus(["1x2:home", "1x2:draw", "1x2:away"], r.h2h, overround);
  if (!result["1x2:home"]) return {};
  return { ...result, ...sharpConsensus(["ou25:over", "ou25:under"], r.ou, overround) };
}

export type ExtraResult = { date: string; home: string; away: string; fh: number; fa: number; ht: { home: number; away: number } | null };
const resultCache = new Map<string, { at: number; rows: ExtraResult[] }>();
/** One tips-only league's results this season, read at most every 3 hours. Empty (never throws) if the site can't be reached. */
export async function extraResults(div: string, now = Date.now()): Promise<ExtraResult[]> {
  const hit = resultCache.get(div);
  if (hit && now - hit.at < 3 * 3_600_000) return hit.rows;
  const d = new Date(now), start = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
  const season = `${String(start).slice(2)}${String(start + 1).slice(2)}`;
  try {
    const res = await fetch(`https://www.football-data.co.uk/mmz4281/${season}/${div}.csv`, { headers: { "User-Agent": "WealthoraBet/1.0 (+https://www.wealthorabet.com)" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`football-data.co.uk ${res.status}`);
    const lines = (await res.text()).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
    const head = fields(lines[0] ?? "");
    const rows = lines.slice(1).flatMap((line): ExtraResult[] => {
      const r = fields(line);
      const v = (k: string) => r[head.indexOf(k)] ?? "";
      const [dd, mm, yy] = v("Date").split("/");
      if (!dd || !mm || !yy || v("FTHG") === "" || v("FTAG") === "") return [];
      const ht = v("HTHG") !== "" && v("HTAG") !== "" ? { home: Number(v("HTHG")), away: Number(v("HTAG")) } : null;
      return [{ date: `${yy.length === 2 ? `20${yy}` : yy}-${mm}-${dd}`, home: v("HomeTeam"), away: v("AwayTeam"), fh: Number(v("FTHG")), fa: Number(v("FTAG")), ht }];
    });
    resultCache.set(div, { at: now, rows });
    return rows;
  } catch (e) {
    console.error("[extra results]", div, e instanceof Error ? e.message : e);
    return hit?.rows ?? [];
  }
}

/**
 * Prices (x100) for one football-data.org match from the free file: same division, date within a day, both teams agreeing, and
 * one clear best row. `overround` = our margin (1.08 = 8%). {} when the file doesn't have the match (yet).
 */
export function freeOddsFor(rows: FreeOddsRow[], code: string, utcDate: string, home: string[], away: string[], overround?: number): Record<string, number> {
  const div = FDCUK_DIV[code];
  if (!div) return {};
  const day = Date.parse(utcDate.slice(0, 10));
  const cands = rows
    .filter((r) => r.div === div && Math.abs(Date.parse(r.date) - day) <= 86_400_000)
    .map((r) => ({ r, h: Math.max(...home.map((n) => sameTeam(spelled(r.home), n))), a: Math.max(...away.map((n) => sameTeam(spelled(r.away), n))) }))
    .filter((c) => c.h >= 0.5 && c.a >= 0.5)
    .sort((x, y) => y.h + y.a - (x.h + x.a));
  const best = cands[0];
  if (!best || (cands[1] && cands[1].h + cands[1].a >= best.h + best.a)) return {};
  const result = sharpConsensus(["1x2:home", "1x2:draw", "1x2:away"], best.r.h2h, overround);
  if (!result["1x2:home"]) return {};
  return { ...result, ...sharpConsensus(["ou25:over", "ou25:under"], best.r.ou, overround) };
}
