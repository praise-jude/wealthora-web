import "server-only";
import { resolveOutcome } from "@/lib/betting";
import { tipsDay, tipsFor, type Tip } from "./aitips";
import { sameTeam } from "./freefeed";
import { getMany } from "./appwrite";
import { lagosToday, scoresOn, type ScoreMatch } from "./scores";

/**
 * Admin → AI Tips Live: today's AI picks, free and Pro, each with its match's live score once it kicks off and whether the pick
 * is winning or losing at that score. Scores come from the Live Scores data (every covered match, refreshed every 30 seconds),
 * matched to the tip by kick-off time and both team names (short or full, so "Barça" still finds Barcelona).
 */
export type TipState = "upcoming" | "winning" | "losing" | "won" | "lost" | "void";
export type LiveTip = Tip & { state: TipState; live: { score: string; minute: string | null; status: ScoreMatch["status"] } | null; scoreId: number | null };

function stateOf(t: Tip, m: ScoreMatch | undefined): TipState {
  if (t.result === "won" || t.result === "lost" || t.result === "void") return t.result;
  if (t.result === "withdrawn") return "void";
  if (!m || !m.score || m.status === "upcoming" || m.status === "off") return "upcoming";
  const r = resolveOutcome(t.market, t.outcome, m.score.home, m.score.away);
  // At full time the score is final even before the tip is graded; while live it's how the pick stands right now.
  if (m.status === "ft") return r === "won" ? "won" : r === "lost" ? "lost" : "void";
  return r === "won" ? "winning" : r === "lost" ? "losing" : "upcoming";
}

export async function tipsLive(now = Date.now()): Promise<{ at: number; tips: LiveTip[]; scoresOk: boolean }> {
  const [tips, scores] = await Promise.all([tipsFor(tipsDay(now), true), scoresOn(lagosToday(now), now).catch(() => null)]);
  // Second source: the site's own live data on each tip's match (the live sync keeps it current), used when the Live Scores data
  // has nothing for the match, so a pick never shows "Not started" while its game is being played.
  type Fx = { status: string; in_play: boolean | null; live_home: number | null; live_away: number | null; live_note: string | null; home_score: number | null; away_score: number | null };
  const fx = tips.length ? await getMany<Fx>("fixtures", [...new Set(tips.map((t) => t.fixtureId))]).catch(() => new Map<string, Fx>()) : new Map<string, Fx>();
  const ownLive = (t: Tip): ScoreMatch | undefined => {
    const f = fx.get(t.fixtureId);
    if (!f) return undefined;
    if (f.status === "settled" && f.home_score != null && f.away_score != null) return { id: 0, status: "ft", score: { home: f.home_score, away: f.away_score }, minute: null } as unknown as ScoreMatch;
    if (f.in_play && f.live_home != null && f.live_away != null && Date.parse(t.startsAt) <= now)
      return { id: 0, status: f.live_note === "HT" ? "ht" : "live", score: { home: f.live_home, away: f.live_away }, minute: f.live_note } as unknown as ScoreMatch;
    return undefined;
  };
  const find = (t: Tip) => {
    const ko = Date.parse(t.startsAt);
    const [home = "", away = ""] = t.match.split(" v ");
    return (scores ?? []).find((m) => Math.abs(Date.parse(m.kickoff) - ko) < 3 * 3_600_000 && Math.max(sameTeam(m.home.name, home), sameTeam(m.home.full, home)) >= 0.5 && Math.max(sameTeam(m.away.name, away), sameTeam(m.away.full, away)) >= 0.5);
  };
  const order: Record<TipState, number> = { winning: 0, losing: 0, upcoming: 1, won: 2, lost: 2, void: 3 };
  const list = tips
    .map((t): LiveTip => {
      const found = find(t);
      const m = found && found.score && found.status !== "upcoming" && found.status !== "off" ? found : (ownLive(t) ?? found);
      const state = stateOf(t, m);
      const live = m && m.score && m.status !== "upcoming" ? { score: `${m.score.home}–${m.score.away}`, minute: m.status === "ht" ? "HT" : m.status === "ft" ? "FT" : m.minute, status: m.status } : t.score ? { score: t.score, minute: "FT", status: "ft" as const } : null;
      return { ...t, state, live, scoreId: m?.id || null };
    })
    .sort((a, b) => order[a.state] - order[b.state] || a.startsAt.localeCompare(b.startsAt));
  return { at: now, tips: list, scoresOk: scores !== null };
}
