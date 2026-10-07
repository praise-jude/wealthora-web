import "server-only";
import { create, get, isConflict, nowIso, update, type Row } from "@/server/appwrite";
import type { FixtureRow } from "@/server/betting";
import { apiGetExtra, feedEnabled } from "@/server/feed";

/**
 * Match centre data for imported fixtures, from API-Football: live minute, events (goals, cards, substitutions) and statistics,
 * head-to-head and the league table. Cached in match_info so pages don't spend the daily API calls: about once a minute while
 * the match is live, every 12 hours before kick-off, and once more after it ends.
 */
export type MatchInfo = {
  status: string; elapsed: number | null; score: { home: number | null; away: number | null };
  events: { minute: number; side: "home" | "away"; type: string; detail: string; player: string }[];
  stats: { label: string; home: string; away: string }[];
  h2h: { date: string; home: string; away: string; score: string }[];
  table: { rank: number; team: string; played: number; points: number; form: string; mine: boolean }[];
  fetchedAt: string;
};

type ApiFx = {
  fixture: { status: { short: string; elapsed: number | null } };
  league: { id: number; season: number };
  teams: { home: { id: number; name: string }; away: { id: number; name: string } };
  goals: { home: number | null; away: number | null };
  events?: { time: { elapsed: number; extra?: number | null }; team: { id: number }; player: { name: string | null }; type: string; detail: string }[];
  statistics?: { team: { id: number }; statistics: { type: string; value: number | string | null }[] }[];
};
type ApiH2h = { fixture: { date: string }; teams: { home: { name: string }; away: { name: string } }; goals: { home: number | null; away: number | null } };
type ApiStand = { league: { standings: { rank: number; team: { id: number; name: string }; points: number; all: { played: number }; form: string | null }[][] } };

const STATS = ["Ball Possession", "Total Shots", "Shots on Goal", "Corner Kicks", "Fouls", "Yellow Cards", "Red Cards"];
const LIVE = new Set(["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"]);

export async function matchInfo(f: Row<FixtureRow & { ext_id?: string | null }>): Promise<MatchInfo | null> {
  if (!f.ext_id?.startsWith("apif:") || !feedEnabled()) return null;
  const apiId = f.ext_id.slice(5);
  const cached = await get<{ data: string; fetched_at: string }>("match_info", f.$id);
  const old = cached ? (JSON.parse(cached.data) as MatchInfo & { ids?: { home: number; away: number; league: number; season: number } }) : null;
  const age = cached ? Date.now() - new Date(cached.fetched_at).getTime() : Infinity;
  const kickoff = new Date(f.starts_at).getTime();
  const live = kickoff <= Date.now() && (f.status === "open" || f.status === "closed");
  const maxAge = live ? 60_000 : kickoff > Date.now() ? 12 * 3_600_000 : old && (old.status === "FT" || old.status === "AET" || old.status === "PEN") ? Infinity : 10 * 60_000;
  if (old && age < maxAge) return old;

  const fx = (await apiGetExtra<ApiFx>(`/fixtures?id=${apiId}`))?.[0];
  if (!fx) return old;
  const ids = { home: fx.teams.home.id, away: fx.teams.away.id, league: fx.league.id, season: fx.league.season };
  // Head-to-head and the table change slowly: fetched only when missing or half a day old.
  const slowStale = !old || !old.h2h.length || age > 12 * 3_600_000;
  const [h2h, stand] = slowStale
    ? await Promise.all([apiGetExtra<ApiH2h>(`/fixtures/headtohead?h2h=${ids.home}-${ids.away}&last=5`), apiGetExtra<ApiStand>(`/standings?league=${ids.league}&season=${ids.season}`)])
    : [null, null];
  const side = (teamId: number): "home" | "away" => (teamId === ids.home ? "home" : "away");
  const statFor = (teamId: number, label: string) => String(fx.statistics?.find((s) => s.team.id === teamId)?.statistics.find((x) => x.type === label)?.value ?? "–");
  const rows = stand?.[0]?.league.standings[0] ?? [];
  const table = rows.length
    ? rows
        .filter((r) => r.rank <= 6 || r.team.id === ids.home || r.team.id === ids.away)
        .map((r) => ({ rank: r.rank, team: r.team.name, played: r.all.played, points: r.points, form: r.form ?? "", mine: r.team.id === ids.home || r.team.id === ids.away }))
    : (old?.table ?? []);
  const info: MatchInfo & { ids: typeof ids } = {
    ids,
    status: fx.fixture.status.short,
    elapsed: fx.fixture.status.elapsed,
    score: fx.goals,
    events: (fx.events ?? []).slice(0, 60).map((e) => ({ minute: e.time.elapsed + (e.time.extra ?? 0), side: side(e.team.id), type: e.type, detail: e.detail, player: e.player.name ?? "" })),
    stats: fx.statistics?.length ? STATS.map((label) => ({ label, home: statFor(ids.home, label), away: statFor(ids.away, label) })).filter((s) => s.home !== "–" || s.away !== "–") : [],
    h2h: h2h ? h2h.map((m) => ({ date: m.fixture.date.slice(0, 10), home: m.teams.home.name, away: m.teams.away.name, score: `${m.goals.home ?? "–"}–${m.goals.away ?? "–"}` })) : (old?.h2h ?? []),
    table,
    fetchedAt: nowIso(),
  };
  const data = { data: JSON.stringify(info), fetched_at: info.fetchedAt };
  if (cached) await update("match_info", f.$id, data);
  else
    await create("match_info", f.$id, data).catch(async (e) => {
      if (isConflict(e)) await update("match_info", f.$id, data);
    });
  return info;
}

export const isLiveStatus = (s: string) => LIVE.has(s);
