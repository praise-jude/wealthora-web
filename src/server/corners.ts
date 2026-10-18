/**
 * Corner and shot predictions (information and tips only: no real-money corner betting until a fast stats feed settles it).
 *
 * Data: football-data.co.uk's free season files (this season and last) for the 8 model leagues, which record every match's
 * corners, shots and shots on target. Updated about twice a week, so predictions are graded a few days after the match.
 *
 * Model, per league: each team's corners for and against per game, relative to the league average, over its last 20 league
 * games (both seasons). Expected home corners = league home average × home team's "for" strength × away team's "against"
 * strength; the same for the away side and for shots and shots on target. Counts are spread with a negative binomial whose
 * extra spread is measured from the league itself (corner totals vary more than a plain Poisson), so the chances aren't
 * over-confident.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { sameTeam } from "./freefeed.ts";
import { create, listAll, nowIso, Q, update } from "./appwrite.ts";
import type { FixtureRow } from "./betting.ts";

const BASE = () => (process.env.FREE_STATS_URL || "https://football-data.co.uk/mmz4281").replace(/\/$/, "");
/** football-data.org competition code → football-data.co.uk division. */
export const STATS_DIV: Record<string, string> = { PL: "E0", ELC: "E1", PD: "SP1", SA: "I1", BL1: "D1", FL1: "F1", DED: "N1", PPL: "P1" };
/** League names on our fixtures → competition code. */
export const LEAGUE_CODE: Record<string, string> = {
  "Premier League": "PL", "Championship (England)": "ELC", Championship: "ELC", "La Liga": "PD", "Serie A": "SA", Bundesliga: "BL1", "Ligue 1": "FL1", Eredivisie: "DED", "Primeira Liga": "PPL",
};
const NAMES: Record<string, string> = {
  "Nott'm Forest": "Nottingham Forest", "Man United": "Manchester United", "Man City": "Manchester City", "Sheffield Weds": "Sheffield Wednesday", QPR: "Queens Park Rangers",
  "West Brom": "West Bromwich", "Ath Madrid": "Atletico Madrid", "Ath Bilbao": "Athletic Bilbao", Espanol: "Espanyol", Sociedad: "Real Sociedad", Betis: "Real Betis", Celta: "Celta Vigo",
  Vallecano: "Rayo Vallecano", "Ein Frankfurt": "Eintracht Frankfurt", "M'gladbach": "Monchengladbach", "FC Koln": "Koln", "Paris SG": "Paris Saint Germain", Rennes: "Stade Rennais",
  Nijmegen: "NEC", "For Sittard": "Fortuna Sittard", "Sp Lisbon": "Sporting", "Sp Braga": "Braga", Guimaraes: "Vitoria Guimaraes",
};
const spelled = (n: string) => NAMES[n] ?? n;

export type StatRow = { date: number; home: string; away: string; hc: number; ac: number; hs: number; as: number; hst: number; ast: number };

/** Season code for a date: "2627" for the 2026/27 season (seasons start in July). */
const seasonCode = (t: number) => { const d = new Date(t); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${String(y).slice(2)}${String(y + 1).slice(2)}`; };
const prevSeason = (code: string) => `${String(Number(code.slice(0, 2)) - 1).padStart(2, "0")}${code.slice(0, 2)}`;

export function parseStats(csv: string): StatRow[] {
  const lines = csv.replace(/^﻿/, "").trim().split(/\r?\n/);
  const h = (lines[0] ?? "").split(",");
  const ix = (k: string) => h.indexOf(k);
  const [iD, iH, iA, iHC, iAC, iHS, iAS, iHST, iAST] = ["Date", "HomeTeam", "AwayTeam", "HC", "AC", "HS", "AS", "HST", "AST"].map(ix);
  if ([iD, iH, iA, iHC, iAC].some((x) => x! < 0)) return [];
  return lines.slice(1).flatMap((l) => {
    const r = l.split(",");
    const [d, mo, y] = (r[iD!] ?? "").split("/");
    const n = (i: number | undefined) => (i! >= 0 ? Number(r[i!]) : NaN);
    const row = { date: Date.parse(`${y!.length === 2 ? `20${y}` : y}-${mo}-${d}T12:00:00Z`), home: spelled(r[iH!] ?? ""), away: spelled(r[iA!] ?? ""), hc: n(iHC), ac: n(iAC), hs: n(iHS), as: n(iAS), hst: n(iHST), ast: n(iAST) };
    return Number.isFinite(row.date) && Number.isFinite(row.hc) && Number.isFinite(row.ac) ? [row] : [];
  });
}

const cache = new Map<string, { at: number; rows: StatRow[] }>();
/** A division's matches (this season and last), oldest first; cached 12 hours. Empty if the site can't be reached. */
export async function divisionStats(div: string, now = Date.now()): Promise<StatRow[]> {
  const hit = cache.get(div);
  if (hit && now - hit.at < 12 * 3_600_000) return hit.rows;
  const cur = seasonCode(now);
  const rows: StatRow[] = [];
  for (const s of [prevSeason(cur), cur]) {
    try {
      const res = await fetch(`${BASE()}/${s}/${div}.csv`, { headers: { "User-Agent": "WealthoraBet/1.0 (+https://www.wealthorabet.com)" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
      if (res.ok) rows.push(...parseStats(await res.text()));
    } catch {
      // keep what loaded
    }
  }
  if (!rows.length) return hit?.rows ?? [];
  rows.sort((a, b) => a.date - b.date);
  cache.set(div, { at: now, rows });
  return rows;
}

// ---------- the model ----------
const LAST = 20, MIN_GAMES = 6;
/** Pull each team's numbers toward the league average, as if it had also played this many average games (tuned on 2025/26:
 * over/under 9.5 log loss 0.689 against 0.695 for the league average alone, 56% right; 0 = 0.710, worse than the average). */
const SHRINK = 20;
type Side = { for: number; against: number; n: number };

/** Negative binomial (mean m, variance k·m; k ≤ 1 = Poisson) probabilities 0..max. */
function nb(m: number, k: number, max = 40): number[] {
  const out: number[] = [];
  if (k <= 1.0001) {
    let p = Math.exp(-m);
    for (let x = 0; x <= max; x++) { out.push(p); p *= m / (x + 1); }
    return out;
  }
  const r = m / (k - 1), q = 1 / k; // success prob
  let p = q ** r;
  for (let x = 0; x <= max; x++) { out.push(p); p *= ((x + r) / (x + 1)) * (1 - q); }
  return out;
}

export type StatPrediction = {
  corners: { home: number; away: number; total: number; lines: { line: number; over: number }[]; most: { home: number; draw: number; away: number } };
  shots: { home: number; away: number }; onTarget: { home: number; away: number };
  games: number;
};

/** Corners and shots expected for a match, or null when either team has fewer than 6 recent league games in the data. */
export function predictStats(rows: StatRow[], home: string, away: string, before = Date.now()): StatPrediction | null {
  const past = rows.filter((r) => r.date < before - 3_600_000);
  if (past.length < 60) return null;
  const recent = past.slice(-380);
  const avg = (f: (r: StatRow) => number) => recent.reduce((a, r) => a + f(r), 0) / recent.length;
  const lg = { hc: avg((r) => r.hc), ac: avg((r) => r.ac), hs: avg((r) => r.hs), as: avg((r) => r.as), hst: avg((r) => r.hst), ast: avg((r) => r.ast) };
  const totals = recent.map((r) => r.hc + r.ac);
  const tm = totals.reduce((a, b) => a + b, 0) / totals.length;
  const disp = Math.max(1, Math.min(1.6, totals.reduce((a, b) => a + (b - tm) ** 2, 0) / totals.length / tm));
  const games = (team: string) => past.filter((r) => sameTeam(r.home, team) >= 0.6 || sameTeam(r.away, team) >= 0.6).slice(-LAST);
  const strength = (team: string, stat: "c" | "s" | "t"): Side | null => {
    const g = games(team);
    if (g.length < MIN_GAMES) return null;
    let f = 0, a = 0;
    for (const r of g) {
      const isHome = sameTeam(r.home, team) >= 0.6;
      const [own, opp, lgOwn, lgOpp] =
        stat === "c" ? (isHome ? [r.hc, r.ac, lg.hc, lg.ac] : [r.ac, r.hc, lg.ac, lg.hc])
        : stat === "s" ? (isHome ? [r.hs, r.as, lg.hs, lg.as] : [r.as, r.hs, lg.as, lg.hs])
        : (isHome ? [r.hst, r.ast, lg.hst, lg.ast] : [r.ast, r.hst, lg.ast, lg.hst]);
      // Each game relative to what an average side gets at that venue.
      f += own / lgOwn; a += opp / lgOpp;
    }
    return { for: (f + SHRINK) / (g.length + SHRINK), against: (a + SHRINK) / (g.length + SHRINK), n: g.length };
  };
  const ch = strength(home, "c"), ca = strength(away, "c");
  if (!ch || !ca) return null;
  const sh = strength(home, "s"), sa = strength(away, "s"), th = strength(home, "t"), ta = strength(away, "t");
  const eh = lg.hc * ch.for * ca.against, ea = lg.ac * ca.for * ch.against;
  const ph = nb(eh, disp), pa = nb(ea, disp);
  const total: number[] = new Array(81).fill(0);
  let mostH = 0, mostD = 0, mostA = 0;
  ph.forEach((x, i) => pa.forEach((y, j) => {
    total[i + j]! += x * y;
    if (i > j) mostH += x * y; else if (i === j) mostD += x * y; else mostA += x * y;
  }));
  const lines = [7.5, 8.5, 9.5, 10.5, 11.5, 12.5].map((line) => ({ line, over: total.reduce((a, p, n) => a + (n > line ? p : 0), 0) }));
  const s = mostH + mostD + mostA;
  return {
    corners: { home: eh, away: ea, total: eh + ea, lines, most: { home: mostH / s, draw: mostD / s, away: mostA / s } },
    shots: { home: sh && sa ? lg.hs * sh.for * sa.against : lg.hs, away: sh && sa ? lg.as * sa.for * sh.against : lg.as },
    onTarget: { home: th && ta ? lg.hst * th.for * ta.against : lg.hst, away: th && ta ? lg.ast * ta.for * th.against : lg.ast },
    games: Math.min(ch.n, ca.n),
  };
}

/** A finished match's real corners and shots, once the season file has it (null until then). */
export function actualStats(rows: StatRow[], home: string, away: string, kickoff: number): StatRow | null {
  return rows.find((r) => Math.abs(r.date - kickoff) < 2 * 86_400_000 && sameTeam(r.home, home) >= 0.6 && sameTeam(r.away, away) >= 0.6) ?? null;
}

/** Predictions for one of our fixtures by its league name (null when the league isn't covered or the teams lack history). */
export async function statsForFixture(f: { league: string; home: string; away: string; starts_at: string }): Promise<StatPrediction | null> {
  const div = STATS_DIV[LEAGUE_CODE[f.league] ?? ""];
  if (!div) return null;
  return predictStats(await divisionStats(div), f.home, f.away, Date.parse(f.starts_at));
}

// ---------- Corner tips: made daily, graded when the stats file has the match ----------

type CornerTipRow = { day: string; fixture_id: string; match: string; league: string; starts_at: string; line: number; pick: string; chance: number; result: string; actual: number | null; created_at: string };
export type CornerTip = { id: string; match: string; league: string; startsAt: string; line: number; pick: "over" | "under"; chance: number; result: string; actual: number | null };
const lagosDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);
const TIPS_PER_DAY = 5, MIN_CHANCE = 0.6;

/**
 * Today's corner tips: for each football match today in a covered league, the total-corners line (8.5, 9.5 or 10.5) and side the
 * model is surest about; the 5 surest picks of 60%+ are kept. Made once a day (fixed ids). Returns how many were made.
 */
export async function makeCornerTips(now = Date.now()): Promise<number> {
  const day = lagosDay(now);
  if ((await listAll<CornerTipRow>("corner_tips", [Q.equal("day", day), Q.limit(1)])).length) return 0;
  const end = Date.parse(`${day}T00:00:00+01:00`) + 86_400_000;
  const fixtures = (await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now + 10 * 60_000).toISOString()), Q.lt("starts_at", new Date(end).toISOString()), Q.limit(400)]))
    .filter((f) => f.sport.toLowerCase() === "football" && LEAGUE_CODE[f.league]);
  const picks: { f: FixtureRow & { $id: string }; line: number; pick: "over" | "under"; chance: number }[] = [];
  for (const f of fixtures) {
    const p = await statsForFixture(f).catch(() => null);
    if (!p) continue;
    let best: { line: number; pick: "over" | "under"; chance: number } | null = null;
    for (const l of p.corners.lines.filter((x) => x.line >= 8.5 && x.line <= 10.5)) {
      for (const [pick, chance] of [["over", l.over], ["under", 1 - l.over]] as const) if (!best || chance > best.chance) best = { line: l.line, pick, chance };
    }
    if (best && best.chance >= MIN_CHANCE) picks.push({ f, ...best });
  }
  const chosen = picks.sort((a, b) => b.chance - a.chance).filter((x, i, all) => all.findIndex((y) => y.f.home === x.f.home && y.f.away === x.f.away) === i).slice(0, TIPS_PER_DAY);
  for (const c of chosen) {
    await create("corner_tips", `ct${c.f.$id}`.slice(0, 80), {
      day, fixture_id: c.f.$id, match: `${c.f.home} v ${c.f.away}`, league: c.f.league, starts_at: c.f.starts_at, line: Math.round(c.line * 10), pick: c.pick,
      chance: Math.round(c.chance * 1000), result: "pending", actual: null, created_at: nowIso(),
    }).catch(() => {});
  }
  return chosen.length;
}

/** Grade corner tips whose match is in the stats file (usually 2–4 days later); void after 10 days without data. */
export async function gradeCornerTips(now = Date.now()): Promise<number> {
  const pending = (await listAll<CornerTipRow>("corner_tips", [Q.equal("result", "pending"), Q.limit(500)])).filter((t) => Date.parse(t.starts_at) < now - 3 * 3_600_000);
  let graded = 0;
  for (const t of pending) {
    const div = STATS_DIV[LEAGUE_CODE[t.league] ?? ""];
    const [home = "", away = ""] = t.match.split(" v ");
    const row = div ? actualStats(await divisionStats(div, now), home, away, Date.parse(t.starts_at)) : null;
    if (row) {
      const total = row.hc + row.ac, line = t.line / 10;
      await update("corner_tips", t.$id, { result: (total > line ? "over" : "under") === t.pick ? "won" : "lost", actual: total });
      graded++;
    } else if (now - Date.parse(t.starts_at) > 10 * 86_400_000) {
      await update("corner_tips", t.$id, { result: "void" });
    }
  }
  return graded;
}

const view = (t: CornerTipRow & { $id: string }): CornerTip => ({ id: t.$id, match: t.match, league: t.league, startsAt: t.starts_at, line: t.line / 10, pick: t.pick === "under" ? "under" : "over", chance: t.chance / 1000, result: t.result, actual: t.actual });

/** Today's corner tips (kick-off order) and the graded record over `days` days. */
export async function cornerTips(now = Date.now(), days = 30): Promise<{ today: CornerTip[]; recent: CornerTip[]; won: number; lost: number }> {
  const [today, graded] = await Promise.all([
    listAll<CornerTipRow>("corner_tips", [Q.equal("day", lagosDay(now)), Q.limit(20)]),
    listAll<CornerTipRow>("corner_tips", [Q.equal("result", ["won", "lost"]), Q.gt("starts_at", new Date(now - days * 86_400_000).toISOString()), Q.limit(1000)]),
  ]);
  const rec = graded.map(view).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  return { today: today.map(view).sort((a, b) => a.startsAt.localeCompare(b.startsAt)), recent: rec.slice(0, 10), won: rec.filter((t) => t.result === "won").length, lost: rec.filter((t) => t.result === "lost").length };
}
