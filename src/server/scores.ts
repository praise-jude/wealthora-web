import "server-only";
import { create, get, list, nowIso, Q, tableName, ttl, update } from "./appwrite";
import { sql } from "./sql";
import { footballDataKey } from "./freefeed";
import { aiAnswer } from "./assistant";
import { matchMinute } from "@/lib/liveodds";

/**
 * The public football hub (/football), like a scores app: every match of the covered competitions by day with club badges and
 * live scores, each league's table and top scorers, and our own news written from the results.
 *
 * Data: football-data.org's free plan (the key the feed already uses). It allows 10 calls a minute, shared with the feed, so
 * everything is cached: today's scores for a minute, other days for 30 minutes, tables for 2 hours, top scorers for 6. Its free
 * plan has scores, tables and scorers but not goal times, cards or line-ups, so those aren't shown.
 *
 * News: other publishers' feeds (BBC, Guardian) need permission for business use, so the hub writes its own: a round-up of each
 * league's results the day after, from the scores and the table only (the AI is told never to invent anything).
 */
const API = () => (process.env.FOOTBALL_DATA_URL || "https://api.football-data.org").replace(/\/$/, "");

/** The competitions on football-data.org's free plan, in the order the hub lists them. */
export const COMPETITIONS: { code: string; name: string; country: string }[] = [
  { code: "PL", name: "Premier League", country: "England" },
  { code: "CL", name: "Champions League", country: "Europe" },
  { code: "PD", name: "La Liga", country: "Spain" },
  { code: "SA", name: "Serie A", country: "Italy" },
  { code: "BL1", name: "Bundesliga", country: "Germany" },
  { code: "FL1", name: "Ligue 1", country: "France" },
  { code: "ELC", name: "Championship", country: "England" },
  { code: "DED", name: "Eredivisie", country: "Netherlands" },
  { code: "PPL", name: "Primeira Liga", country: "Portugal" },
  { code: "BSA", name: "Brasileirão", country: "Brazil" },
  { code: "CLI", name: "Copa Libertadores", country: "South America" },
  { code: "EC", name: "European Championship", country: "Europe" },
  { code: "WC", name: "World Cup", country: "World" },
];
export const competition = (code: string) => COMPETITIONS.find((c) => c.code === code.toUpperCase()) ?? null;

type Team = { id: number; name: string; shortName?: string; tla?: string; crest?: string };
type ApiMatch = {
  id: number; utcDate: string; status: string; minute?: number | string | null; matchday?: number | null;
  competition: { code: string; name: string; emblem?: string }; homeTeam: Team; awayTeam: Team;
  score: { winner?: string | null; fullTime: { home: number | null; away: number | null }; halfTime?: { home: number | null; away: number | null } };
};
export type ScoreMatch = {
  id: number; code: string; league: string; emblem: string | null; kickoff: string; status: "upcoming" | "live" | "ht" | "ft" | "off";
  minute: string | null; home: { id: number; name: string; full: string; crest: string | null }; away: { id: number; name: string; full: string; crest: string | null };
  score: { home: number; away: number } | null; ht: { home: number; away: number } | null; matchday: number | null;
};
export type TableRow = { pos: number; team: string; crest: string | null; played: number; won: number; draw: number; lost: number; gd: number; points: number; form: string | null };
export type Scorer = { player: string; team: string; crest: string | null; goals: number; assists: number | null; penalties: number | null };

async function call<T>(path: string): Promise<T> {
  const k = footballDataKey();
  if (!k) throw new Error("FOOTBALL_DATA_KEY is not set");
  const res = await fetch(`${API()}${path}`, { headers: { "X-Auth-Token": k }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`football-data.org ${res.status}`);
  return (await res.json()) as T;
}

const name = (t: Team) => t.shortName || t.name;
function view(m: ApiMatch): ScoreMatch {
  const live = m.status === "IN_PLAY" || m.status === "LIVE";
  const ft = m.status === "FINISHED" || m.status === "AWARDED";
  const off = ["POSTPONED", "SUSPENDED", "CANCELLED"].includes(m.status);
  const has = m.score.fullTime.home != null && m.score.fullTime.away != null;
  const ht = m.score.halfTime?.home != null && m.score.halfTime.away != null ? { home: m.score.halfTime.home, away: m.score.halfTime.away } : null;
  return {
    id: m.id, code: m.competition.code, league: competition(m.competition.code)?.name ?? m.competition.name, emblem: m.competition.emblem ?? null,
    kickoff: m.utcDate, status: off ? "off" : ft ? "ft" : m.status === "PAUSED" ? "ht" : live ? "live" : "upcoming",
    minute: live && m.minute != null && m.minute !== "" ? `${m.minute}'` : null,
    home: { id: m.homeTeam.id, name: name(m.homeTeam), full: m.homeTeam.name, crest: m.homeTeam.crest ?? null }, away: { id: m.awayTeam.id, name: name(m.awayTeam), full: m.awayTeam.name, crest: m.awayTeam.crest ?? null },
    score: has ? { home: m.score.fullTime.home!, away: m.score.fullTime.away! } : null, ht, matchday: m.matchday ?? null,
  };
}

/** A Lagos day (YYYY-MM-DD) as the UTC window football-data.org filters on. */
const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);
export const lagosToday = (now = Date.now()) => new Date(now + 3_600_000).toISOString().slice(0, 10);
/** The Lagos day `offset` days from today (-1 yesterday, 1 tomorrow). */
export const lagosDayFromToday = (offset: number) => lagosToday(Date.now() + offset * 86_400_000);

/** The last scores that loaded for each day, shown if a later call is refused (the free plan allows 10 calls a minute). */
const lastGood = new Map<string, { at: number; rows: ScoreMatch[] }>();

/**
 * Every covered match on a Lagos day, kick-off order. Today's are fetched at most every 30 seconds, other days every 30 minutes.
 * If the API refuses a call, the last scores that loaded (up to 15 minutes old) are shown instead of an error. The free plan
 * sends no match minute, so live matches get one from the kick-off time (the same clock as live betting), fresh on every call.
 */
export async function scoresOn(day: string, now = Date.now()): Promise<ScoreMatch[]> {
  const today = day === lagosToday(now);
  let rows: ScoreMatch[];
  try {
    rows = await ttl(`scores:${day}`, today ? 30_000 : 30 * 60_000, async () => {
      const start = Date.parse(`${day}T00:00:00+01:00`);
      // The API's dates are UTC and dateTo is exclusive: ask for the two UTC days the Lagos day touches, then keep the Lagos day's matches.
      // Name the competitions: without them football-data.org answers from an old cached list (every match still "TIMED", no
      // live scores), seen 24 Oct 2026; with them it gives live minutes and scores.
      const comps = COMPETITIONS.map((c) => c.code).join(",");
      const j = await call<{ matches: ApiMatch[] }>(`/v4/matches?dateFrom=${utcDay(start)}&dateTo=${utcDay(start + 86_399_000 + 86_400_000)}&competitions=${comps}`);
      return j.matches
        .filter((m) => Date.parse(m.utcDate) >= start && Date.parse(m.utcDate) < start + 86_400_000)
        .map(view)
        .sort((a, b) => a.kickoff.localeCompare(b.kickoff) || a.home.name.localeCompare(b.home.name));
    });
    lastGood.set(day, { at: now, rows });
  } catch (e) {
    const prev = lastGood.get(day);
    if (!prev || now - prev.at > 15 * 60_000) throw e;
    rows = prev.rows;
  }
  return rows.map((m) => (m.status === "live" && !m.minute ? { ...m, minute: matchMinute(m.kickoff, now).note } : m));
}

/** A league's table (cached 2 hours). Null for cups without one. */
export function leagueTable(code: string): Promise<{ table: TableRow[]; matchday: number | null } | null> {
  return ttl(`table:${code}`, 2 * 3_600_000, async () => {
    const j = await call<{ season?: { currentMatchday?: number | null }; standings?: { type: string; table: { position: number; team: Team; playedGames: number; won: number; draw: number; lost: number; goalDifference: number; points: number; form?: string | null }[] }[] }>(`/v4/competitions/${code}/standings`);
    // One overall table only: a cup split into groups has several, and showing just one of them would mislead.
    const totals = j.standings?.filter((s) => s.type === "TOTAL") ?? [];
    const total = totals.length === 1 ? totals[0] : null;
    if (!total) return null;
    return {
      matchday: j.season?.currentMatchday ?? null,
      table: total.table.map((r) => ({ pos: r.position, team: name(r.team), crest: r.team.crest ?? null, played: r.playedGames, won: r.won, draw: r.draw, lost: r.lost, gd: r.goalDifference, points: r.points, form: r.form ?? null })),
    };
  });
}

/** The league's top 10 scorers (cached 6 hours). */
export function topScorers(code: string): Promise<Scorer[]> {
  return ttl(`scorers:${code}`, 6 * 3_600_000, async () => {
    const j = await call<{ scorers: { player: { name: string }; team: Team; goals: number; assists?: number | null; penalties?: number | null }[] }>(`/v4/competitions/${code}/scorers?limit=10`);
    return j.scorers.map((s) => ({ player: s.player.name, team: name(s.team), crest: s.team.crest ?? null, goals: s.goals, assists: s.assists ?? null, penalties: s.penalties ?? null }));
  });
}

/** This league's matches of the current round (cached like the table). */
export function roundMatches(code: string, matchday: number): Promise<ScoreMatch[]> {
  return ttl(`round:${code}:${matchday}`, 10 * 60_000, async () => (await call<{ matches: ApiMatch[] }>(`/v4/competitions/${code}/matches?matchday=${matchday}`)).matches.map(view));
}

// ---------- news ----------
export type NewsItem = { id: string; kind: string; league: string; code: string | null; day: string; title: string; body: string; createdAt: string };
type NewsRow = { kind: string; league: string; code: string | null; day: string; title: string; body: string; created_at: string };
const newsView = (r: NewsRow & { $id: string }): NewsItem => ({ id: r.$id, kind: r.kind, league: r.league, code: r.code, day: r.day, title: r.title, body: r.body, createdAt: r.created_at });

export async function latestNews(limit = 20): Promise<NewsItem[]> {
  return (await list<NewsRow>("football_news", [Q.desc("created_at"), Q.limit(limit)])).rows.map(newsView);
}
export async function newsItem(id: string): Promise<NewsItem | null> {
  if (!/^[a-z0-9]{1,60}$/i.test(id)) return null;
  const r = await get<NewsRow>("football_news", id);
  return r ? newsView({ ...r, $id: id }) : null;
}

const dayName = (day: string) => new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });

/**
 * Yesterday's results round-ups, one per league that played: the scores and the table's top four, written up by the AI from those
 * numbers only, or as a plain list when no AI is connected. Each is written once (fixed id); at most 3 leagues per run, because
 * the tables share the API's 10 calls a minute with the feed. Returns how many were written.
 */
export async function writeRoundups(now = Date.now()): Promise<number> {
  if (!footballDataKey()) return 0;
  const day = lagosToday(now - 86_400_000);
  const results = (await scoresOn(day, now)).filter((m) => m.status === "ft" && m.score && competition(m.code));
  const byLeague = new Map<string, ScoreMatch[]>();
  for (const m of results) byLeague.set(m.code, [...(byLeague.get(m.code) ?? []), m]);
  let written = 0;
  for (const [code, ms] of byLeague) {
    if (written >= 3) break;
    const id = `ru${code.toLowerCase()}${day.replace(/-/g, "")}`;
    if (await get("football_news", id)) continue;
    const league = ms[0]!.league;
    const table = await leagueTable(code).catch(() => null);
    const lines = ms.map((m) => `${m.home.name} ${m.score!.home}-${m.score!.away} ${m.away.name}`);
    const top = table?.table.slice(0, 4).map((r) => `${r.pos}. ${r.team} ${r.points} pts (${r.played} played)`) ?? [];
    const title = `${league} results round-up: ${dayName(day)}`;
    const plain = [`Here are ${dayName(day)}'s ${league} results:`, "", ...lines, ...(top.length ? ["", "The top of the table:", ...top] : [])].join("\n");
    const system =
      "You write a short football results round-up (120 to 220 words) for a Nigerian sports site. Use ONLY the scores and table given. " +
      "Never invent goal scorers, minutes, cards, injuries, quotes, managers or any fact not given. No betting advice. Plain, lively English, " +
      "short paragraphs, no headings, no markdown.";
    const ai = await aiAnswer(system, JSON.stringify({ league, day: dayName(day), results: lines, table_top4: top })).catch(() => null);
    // The AI's text is used only if it is a sensible length; the scores list always follows it, so every number can be checked.
    const body = ai && ai.length > 200 && ai.length < 2500 ? `${ai.trim()}\n\n${lines.join("\n")}` : plain;
    try {
      await create("football_news", id, { kind: "roundup", league, code, day, title, body, created_at: nowIso() });
      written++;
    } catch {
      // Written by another server at the same moment.
    }
  }
  return written;
}

/**
 * Live Scores Pro: the parts of the hub beyond today's scores (other days, tables, top scorers, news) come with AI Tips Pro.
 * Admins always see everything, and so does everyone while Pro isn't on sale (a lock nobody can buy their way past helps no one).
 */
export async function scoresPro(user: { id: string; role: string }): Promise<boolean> {
  if (user.role !== "user") return true;
  const [{ aiOff, gameOff }, { proUntil }] = await Promise.all([import("./gamecontrols"), import("./tipspro")]);
  if ((await aiOff("tips").catch(() => false)) || (await gameOff("tips-pro").catch(() => false))) return true;
  return Boolean(await proUntil(user.id).catch(() => null));
}

// ---------- Match Centre (Deep Data plan) ----------
type Person = { id: number | null; name: string | null };
type ApiDetail = ApiMatch & {
  venue?: string | null; attendance?: number | null; injuryTime?: number | null; referees?: { name: string; type?: string }[];
  goals?: { minute: number; injuryTime: number | null; type: string; team: { id: number }; scorer: Person; assist: Person | null; score: { home: number; away: number } }[];
  bookings?: { minute: number; team: { id: number }; player: Person; card: string }[];
  substitutions?: { minute: number; team: { id: number }; playerOut: Person; playerIn: Person }[];
  homeTeam: Team & DetailTeam; awayTeam: Team & DetailTeam;
};
type DetailTeam = { formation?: string | null; lineup?: { name: string; position: string | null; shirtNumber: number | null }[]; bench?: { name: string; position: string | null; shirtNumber: number | null }[] };

export type TimelineEvent = { minute: number; extra: number | null; side: "home" | "away"; kind: "goal" | "own" | "pen" | "yellow" | "red" | "sub"; text: string; detail: string | null; score: string | null };
export type Lineup = { formation: string | null; starters: { name: string; number: number | null; position: string | null }[]; bench: { name: string; number: number | null; position: string | null }[] };
export type MatchDetail = ScoreMatch & {
  venue: string | null; attendance: number | null; referee: string | null;
  events: TimelineEvent[]; lineups: { home: Lineup; away: Lineup } | null; deep: boolean;
};

/**
 * One match's centre: score, the real minute, goals (scorer, assist), cards, substitutions and line-ups. Cached 30 seconds while
 * it's live, an hour before kick-off, 6 hours once finished; everyone viewing a match shares the one call. `deep` is false when
 * the key is on a plan without these details (then only the score shows).
 */
export function matchDetail(id: number): Promise<MatchDetail | null> {
  return ttl(`detail:${id}`, 30_000, async () => {
    // A finished match already in our archive: no API call.
    const saved = await archivedDetail(id);
    if (saved) return saved;
    const m = await call<ApiDetail>(`/v4/matches/${id}`).catch((e: Error) => (e.message.includes(" 404") ? null : Promise.reject(e)));
    if (!m) return null;
    const base = view(m);
    const side = (teamId: number): "home" | "away" => (teamId === m.awayTeam.id ? "away" : "home");
    const events: TimelineEvent[] = [
      ...(m.goals ?? []).map((g) => ({
        minute: g.minute, extra: g.injuryTime, side: side(g.team.id), kind: (g.type === "OWN" ? "own" : g.type === "PENALTY" ? "pen" : "goal") as TimelineEvent["kind"],
        text: g.scorer.name ?? "Goal", detail: g.type === "OWN" ? "Own goal" : g.type === "PENALTY" ? "Penalty" : g.assist?.name ? `Assist: ${g.assist.name}` : null,
        score: `${g.score.home}–${g.score.away}`,
      })),
      ...(m.bookings ?? []).map((b) => ({ minute: b.minute, extra: null, side: side(b.team.id), kind: (b.card.includes("RED") ? "red" : "yellow") as TimelineEvent["kind"], text: b.player.name ?? "Card", detail: b.card === "YELLOW_RED" ? "Second yellow" : null, score: null })),
      ...(m.substitutions ?? []).map((s) => ({ minute: s.minute, extra: null, side: side(s.team.id), kind: "sub" as const, text: s.playerIn.name ?? "On", detail: s.playerOut.name ? `Off: ${s.playerOut.name}` : null, score: null })),
    ].sort((a, b) => a.minute - b.minute || (a.extra ?? 0) - (b.extra ?? 0));
    const lineup = (t: DetailTeam): Lineup => ({
      formation: t.formation ?? null,
      starters: (t.lineup ?? []).map((p) => ({ name: p.name, number: p.shirtNumber, position: p.position })),
      bench: (t.bench ?? []).map((p) => ({ name: p.name, number: p.shirtNumber, position: p.position })),
    });
    const deep = "goals" in m;
    return {
      ...base,
      // The real minute (and stoppage time) when the plan sends it.
      minute: base.status !== "live" ? base.minute : typeof m.minute === "number" ? `${m.minute}${m.injuryTime ? `+${m.injuryTime}` : ""}'` : matchMinute(base.kickoff).note,
      venue: m.venue ?? null, attendance: m.attendance ?? null, referee: m.referees?.find((r) => !r.type || r.type === "REFEREE")?.name ?? null,
      events, lineups: m.homeTeam.lineup?.length || m.awayTeam.lineup?.length ? { home: lineup(m.homeTeam), away: lineup(m.awayTeam) } : null, deep,
    };
  });
}

// ---------- Match header (countdown, form, positions) ----------
export type FormResult = { r: "W" | "D" | "L"; text: string };

/** A team's last 5 results, oldest first (cached 6 hours: one call per team). */
export function teamForm(teamId: number, now = Date.now()): Promise<FormResult[]> {
  return ttl(`form:${teamId}`, 6 * 3_600_000, async () => {
    // Our archive first (no API call); the feed only when it doesn't have 5 recent results yet.
    const saved = await archivedForm(teamId, now).catch(() => null);
    if (saved) return saved;
    const from = new Date(now - 150 * 86_400_000).toISOString().slice(0, 10), to = new Date(now + 86_400_000).toISOString().slice(0, 10);
    const j = await call<{ matches: ApiMatch[] }>(`/v4/teams/${teamId}/matches?status=FINISHED&dateFrom=${from}&dateTo=${to}`);
    return j.matches
      .filter((m) => m.score.fullTime.home != null && m.score.fullTime.away != null)
      .sort((a, b) => a.utcDate.localeCompare(b.utcDate))
      .slice(-5)
      .map((m) => {
        const home = m.homeTeam.id === teamId;
        const us = home ? m.score.fullTime.home! : m.score.fullTime.away!, them = home ? m.score.fullTime.away! : m.score.fullTime.home!;
        const r: FormResult["r"] = us > them ? "W" : us === them ? "D" : "L";
        return { r, text: `${r === "W" ? "Won" : r === "D" ? "Drew" : "Lost"} ${us}–${them} ${home ? "v" : "at"} ${name(home ? m.awayTeam : m.homeTeam)}` };
      });
  });
}

export type HeaderSide = { name: string; crest: string | null; form: FormResult[]; position: number | null };
export type MatchHeaderData = {
  id: number; code: string; league: string; round: number | null; venue: string | null; kickoff: string;
  status: ScoreMatch["status"]; minute: string | null; score: ScoreMatch["score"]; home: HeaderSide; away: HeaderSide;
};

/** Everything the match header shows for one scores-app match: form and league positions as well (each piece optional). */
export async function headerById(id: number): Promise<MatchHeaderData | null> {
  const m = await matchDetail(id).catch(() => null);
  if (!m) return null;
  const [hf, af, table] = await Promise.all([teamForm(m.home.id).catch(() => []), teamForm(m.away.id).catch(() => []), leagueTable(m.code).catch(() => null)]);
  const pos = (n: string) => table?.table.find((r) => r.team === n)?.pos ?? null;
  return {
    id: m.id, code: m.code, league: m.league, round: m.matchday, venue: m.venue, kickoff: m.kickoff, status: m.status, minute: m.minute, score: m.score,
    home: { name: m.home.name, crest: m.home.crest, form: hf, position: pos(m.home.name) },
    away: { name: m.away.name, crest: m.away.crest, form: af, position: pos(m.away.name) },
  };
}

/** The header for one of our own fixtures (found by kick-off day and both team names), or null when the scores data hasn't it. */
export async function headerForFixture(f: { home: string; away: string; startsAt: string }): Promise<MatchHeaderData | null> {
  const ko = Date.parse(f.startsAt);
  const day = lagosToday(ko);
  const { sameTeam } = await import("./freefeed");
  const same = (a: string, t: ScoreMatch["home"]) => Math.max(sameTeam(a, t.name), sameTeam(a, t.full)) >= 0.5;
  const m = (await scoresOn(day).catch(() => [])).find((x) => Math.abs(Date.parse(x.kickoff) - ko) < 3 * 3_600_000 && same(f.home, x.home) && same(f.away, x.away));
  return m ? headerById(m.id) : null;
}

// ---------- Our own archive of the feed ----------
/**
 * Every finished match the paid feed has given us is kept in our own table (football_archive): result, half-time, venue,
 * referee and the full detail (goals, cards, substitutions, line-ups, in our own format). It stays if the subscription ends, and
 * the site reads it first, so finished matches and team form cost no API calls. Filled by archiveRun (housekeeping): today's and
 * yesterday's finished matches, then this season's earlier matches competition by competition, and the details a few per run
 * (the API allows 10 calls a minute, shared with the rest of the site).
 */
type ArchiveRow = { code: string; utc_date: string; home_id: number; home: string; away_id: number; away: string; hg: number | null; ag: number | null; status: string; detail: string | null };
const ARCHIVE_STATE = "archiveState";

async function saveBasics(matches: ApiMatch[]): Promise<number> {
  const done = matches.filter((m) => m.status === "FINISHED" && m.score.fullTime.home != null && m.score.fullTime.away != null);
  for (const m of done) {
    await sql(
      `INSERT INTO ${tableName("football_archive")} (id, code, utc_date, home_id, home, away_id, away, hg, ag, ht_h, ht_a, matchday, status, saved_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'FINISHED', $13)
       ON CONFLICT (id) DO UPDATE SET hg = EXCLUDED.hg, ag = EXCLUDED.ag, ht_h = EXCLUDED.ht_h, ht_a = EXCLUDED.ht_a, status = 'FINISHED'`,
      [`fa${m.id}`, m.competition.code, m.utcDate, m.homeTeam.id, name(m.homeTeam), m.awayTeam.id, name(m.awayTeam), m.score.fullTime.home, m.score.fullTime.away,
        m.score.halfTime?.home ?? null, m.score.halfTime?.away ?? null, m.matchday ?? null, new Date().toISOString()],
    );
  }
  return done.length;
}

/** A finished match's saved Match Centre (no API call), or null when it isn't archived with its details yet. */
export async function archivedDetail(id: number): Promise<MatchDetail | null> {
  const r = await get<ArchiveRow>("football_archive", `fa${id}`).catch(() => null);
  if (!r?.detail) return null;
  try {
    return JSON.parse(r.detail) as MatchDetail;
  } catch {
    return null;
  }
}

/** One archive round. Returns what it did, e.g. "12 results · 3 details · Premier League season". */
export async function archiveRun(now = Date.now()): Promise<string> {
  if (!footballDataKey()) return "no key";
  const notes: string[] = [];
  // 1. Today's and yesterday's finished matches (from the cached scores: no extra call).
  const recent = [...(await scoresOn(lagosToday(now - 86_400_000), now).catch(() => [])), ...(await scoresOn(lagosToday(now), now).catch(() => []))];
  const finishedIds = recent.filter((m) => m.status === "ft").map((m) => m.id);
  if (finishedIds.length) {
    // Basic rows come from the detail call below; make sure each has a row to fill.
    for (const id of finishedIds) if (!(await get("football_archive", `fa${id}`).catch(() => null))) {
      const m = recent.find((x) => x.id === id)!;
      await sql(
        `INSERT INTO ${tableName("football_archive")} (id, code, utc_date, home_id, home, away_id, away, hg, ag, ht_h, ht_a, matchday, status, saved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'FINISHED', $13) ON CONFLICT (id) DO NOTHING`,
        [`fa${id}`, m.code, m.kickoff, m.home.id, m.home.name, m.away.id, m.away.name, m.score?.home ?? null, m.score?.away ?? null, m.ht?.home ?? null, m.ht?.away ?? null, m.matchday, new Date().toISOString()],
      );
    }
    notes.push(`${finishedIds.length} recent results`);
  }
  // 2. This season's earlier results: one competition per run until every one is in.
  const st = await get<{ value: string }>("settings", ARCHIVE_STATE).catch(() => null);
  const state = st ? (JSON.parse(st.value) as { seasons: string[] }) : { seasons: [] };
  const next = COMPETITIONS.find((c) => !state.seasons.includes(c.code));
  if (next) {
    const j = await call<{ matches: ApiMatch[] }>(`/v4/competitions/${next.code}/matches?status=FINISHED`).catch(() => null);
    if (j) {
      notes.push(`${await saveBasics(j.matches)} ${next.name} results`);
      state.seasons.push(next.code);
      const value = JSON.stringify(state);
      if (st) await update("settings", ARCHIVE_STATE, { value, updated_at: nowIso() });
      else await create("settings", ARCHIVE_STATE, { value, updated_by: null, updated_at: nowIso() });
    }
  }
  // 3. Details (goals, cards, substitutions, line-ups) for finished matches that don't have them yet, newest first, 3 per run.
  const todo = await sql<{ id: string }>(`SELECT id FROM ${tableName("football_archive")} WHERE detail IS NULL AND status = 'FINISHED' ORDER BY utc_date DESC LIMIT 3`, []);
  let details = 0;
  for (const { id } of todo.rows) {
    const d = await matchDetail(Number(id.slice(2))).catch(() => null);
    if (!d || d.status !== "ft") continue;
    await update("football_archive", id, { detail: JSON.stringify(d), venue: d.venue, referee: d.referee, hg: d.score?.home ?? null, ag: d.score?.away ?? null });
    details++;
  }
  if (details) notes.push(`${details} match details`);
  return notes.join(" · ") || "up to date";
}

/** A team's last 5 results from our archive (oldest first), or null when the archive has fewer than 5 recent ones. */
export async function archivedForm(teamId: number, now = Date.now()): Promise<FormResult[] | null> {
  const r = await sql<{ home_id: number; home: string; away: string; hg: number; ag: number }>(
    `SELECT home_id, home, away, hg, ag FROM ${tableName("football_archive")} WHERE (home_id = $1 OR away_id = $1) AND hg IS NOT NULL AND utc_date >= $2 ORDER BY utc_date DESC LIMIT 5`,
    [teamId, new Date(now - 150 * 86_400_000).toISOString()],
  );
  if (r.rows.length < 5) return null;
  return r.rows.reverse().map((m) => {
    const home = Number(m.home_id) === teamId;
    const us = home ? m.hg : m.ag, them = home ? m.ag : m.hg;
    const res: FormResult["r"] = us > them ? "W" : us === them ? "D" : "L";
    return { r: res, text: `${res === "W" ? "Won" : res === "D" ? "Drew" : "Lost"} ${us}–${them} ${home ? "v" : "at"} ${home ? m.away : m.home}` };
  });
}

/** For Admin → System Health: how much of the feed we hold ourselves. */
export async function archiveStats(): Promise<{ matches: number; detailed: number; competitions: number; oldest: string | null }> {
  const r = await sql<{ n: number; d: number; c: number; oldest: string | null }>(
    `SELECT COUNT(*)::int AS n, COUNT(detail)::int AS d, COUNT(DISTINCT code)::int AS c, MIN(utc_date)::text AS oldest FROM ${tableName("football_archive")}`, [],
  );
  const x = r.rows[0];
  return { matches: Number(x?.n ?? 0), detailed: Number(x?.d ?? 0), competitions: Number(x?.c ?? 0), oldest: x?.oldest ?? null };
}

// ---------- Settling minute markets (m10 / m15 / m20) ----------
/**
 * "Result after 10 / 15 / 20 minutes" picks are settled from the goal minutes in the Match Centre data (archive first, then the
 * feed): the score after the last goal scored in or before that minute. Paid only when the goal list adds up to the final
 * score, so a missing goal can never settle a pick wrongly; a match whose goal data never arrives has these picks voided
 * (stakes back) 3 days after it was settled. A few matches per run. Returns how many matches were settled.
 */
export async function settleMinuteMarkets(now = Date.now(), max = 4): Promise<number> {
  const { getMany: many, listAll: all } = await import("./appwrite");
  const { settleEventLegs } = await import("./betting");
  const { sameTeam } = await import("./freefeed");
  type Sel = { fixture_id: string; market: string; status: string };
  type Fx = { home: string; away: string; starts_at: string; status: string; settled_at: string | null; home_score: number | null; away_score: number | null };
  const open = await all<Sel>("selections", [Q.equal("status", "open"), Q.equal("market", ["m10", "m15", "m20"]), Q.limit(20_000)]);
  const ids = [...new Set(open.map((s) => s.fixture_id))];
  if (!ids.length) return 0;
  const fixtures = [...(await many<Fx>("fixtures", ids)).entries()].filter(([, f]) => f.status === "settled" || f.status === "void");
  let done = 0;
  for (const [id, f] of fixtures.slice(0, max)) {
    if (f.status === "void") {
      await settleEventLegs(id, () => "void");
      continue;
    }
    const ko = Date.parse(f.starts_at);
    const same = (a: string, t: ScoreMatch["home"]) => Math.max(sameTeam(a, t.name), sameTeam(a, t.full)) >= 0.5;
    const m = (await scoresOn(lagosToday(ko), now).catch(() => [])).find((x) => Math.abs(Date.parse(x.kickoff) - ko) < 3 * 3_600_000 && same(f.home, x.home) && same(f.away, x.away));
    const d = m ? await matchDetail(m.id).catch(() => null) : null;
    const goals = d?.deep && d.status === "ft" ? d.events.filter((e) => e.kind === "goal" || e.kind === "pen" || e.kind === "own") : null;
    // The goal list must account for every goal of the final score before anything is paid on it.
    const complete = goals !== null && f.home_score != null && f.away_score != null && goals.length === f.home_score + f.away_score;
    let decide: ((market: string, outcome: string) => "won" | "lost" | "void") | null = null;
    if (complete) {
      decide = (market, outcome) => {
        const minute = Number(market.slice(1));
        const last = goals!.filter((g) => g.minute <= minute && !(g.extra && g.minute >= 45)).at(-1);
        const [h, a] = (last?.score ?? "0–0").split("–").map(Number);
        const res = h! > a! ? "home" : h! < a! ? "away" : "draw";
        return res === outcome ? "won" : "lost";
      };
    } else if (now - Date.parse(f.settled_at ?? f.starts_at) > 3 * 86_400_000) decide = () => "void";
    if (!decide) continue;
    await settleEventLegs(id, decide);
    done++;
  }
  return done;
}
