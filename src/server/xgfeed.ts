/**
 * Expected goals (xG) from understat: one call per league per season returns every match with the xG each side created.
 *
 * Why bother: the model in lib/ratings.ts normally learns from final scores, which are a very noisy signal — a 3-0 win built on a
 * 0.4 xG fluke looks the same as a dominant 2-1. Shot quality (xG) predicts future results far better than the scoreline does, so
 * ratings fitted on xG are steadier and less fooled by a lucky finish. We keep BOTH: the goals model as the base, and an xG model
 * blended in only where it earns it, exactly like the market blend.
 *
 * understat is free, has no key, and covers the big five leagues plus the RFPL. It is an unofficial JSON endpoint used by their own
 * pages, so this is deliberately defensive: any change in shape, a non-200 or a slow answer just means "no xG this run", never a
 * crash, and the engine carries on with the goals-only model. Requests are paced, because the site throttles.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { sameTeam } from "./freefeed.ts";

const URL_BASE = (process.env.UNDERSTAT_URL || "https://understat.com").replace(/\/$/, "");
/** understat's own pages send these; without them the endpoint answers with HTML instead of JSON. */
const HEADERS = { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" };
/** Be polite to a free site: a pause between calls, and a hard timeout so a hang never stalls the sync. */
const PAUSE_MS = 1_500;
const TIMEOUT_MS = 25_000;

/** understat's league slug for each competition code the engine already knows. Missing = not covered by xG. */
export const XG_LEAGUES: Record<string, string> = { PL: "EPL", PD: "La_Liga", BL1: "Bundesliga", SA: "Serie_A", FL1: "Ligue_1" };

export type XgMatch = {
  home: string;
  away: string;
  /** Kick-off as a timestamp; understat gives no timezone, so we read it as UTC. */
  at: number;
  xgHome: number;
  xgAway: number;
  goalsHome: number | null;
  goalsAway: number | null;
};

type ApiSide = { title?: string; short_title?: string };
type ApiMatch = { isResult?: boolean; h?: ApiSide; a?: ApiSide; goals?: { h?: string; a?: string }; xG?: { h?: string; a?: string }; datetime?: string };
type ApiLeague = { teams?: Record<string, unknown>; dates?: ApiMatch[] };

/** xG for one league-season (season = the year it starts), or null when the call fails or the shape changed. */
export async function xgSeason(slug: string, season: number): Promise<XgMatch[]> {
  let json: ApiLeague;
  try {
    const res = await fetch(`${URL_BASE}/getLeagueData/${encodeURIComponent(slug)}/${season}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return [];
    json = (await res.json()) as ApiLeague;
  } catch {
    // A timeout, a block, or understat changing its shape: no xG this run, and the caller falls back to goals only.
    return [];
  }
  const out: XgMatch[] = [];
  for (const m of json.dates ?? []) {
    const home = m.h?.title ?? m.h?.short_title;
    const away = m.a?.title ?? m.a?.short_title;
    const xh = Number(m.xG?.h);
    const xa = Number(m.xG?.a);
    // Only played matches with a real xG figure for both sides: a fixture with no result has no xG yet.
    if (!home || !away || !m.isResult || !Number.isFinite(xh) || !Number.isFinite(xa)) continue;
    const gh = m.goals?.h == null ? null : Number(m.goals.h);
    const ga = m.goals?.a == null ? null : Number(m.goals.a);
    out.push({ home, away, at: Date.parse(`${(m.datetime ?? "").replace(" ", "T")}Z`), xgHome: xh, xgAway: xa, goalsHome: Number.isFinite(gh!) ? gh : null, goalsAway: Number.isFinite(ga!) ? ga : null });
  }
  return out;
}

export const xgEnabled = () => Object.keys(XG_LEAGUES).length > 0;

/** Pause between understat calls, so a season sweep doesn't look like an attack. */
export const xgPause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

/**
 * The xG for one of our stored matches, matched to understat's by team names and date (under a day apart: kick-off times differ
 * between the two sources). Uses the same name matching as the rest of the app, and insists on one clear best match.
 */
export function matchXg(
  f: { home: string; away: string; at: number },
  rows: XgMatch[],
): { xgHome: number; xgAway: number } | null {
  const cands = rows
    .filter((x) => Math.abs(x.at - f.at) < 36 * 3_600_000)
    .map((x) => {
      // Accept a match either way round: understat's home/away can disagree with ours on a moved tie.
      const direct = Math.min(sameTeam(f.home, x.home), sameTeam(f.away, x.away));
      const flipped = Math.min(sameTeam(f.home, x.away), sameTeam(f.away, x.home));
      return { x, s: Math.max(direct, flipped) };
    })
    .filter((c) => c.s >= 0.5)
    .sort((a, b) => b.s - a.s);
  if (!cands.length || (cands.length > 1 && cands[0]!.s === cands[1]!.s)) return null;
  const x = cands[0]!.x;
  // Keep the sides the right way round, even when we matched them flipped.
  const flipped = Math.min(sameTeam(f.home, x.home), sameTeam(f.away, x.away)) < Math.min(sameTeam(f.home, x.away), sameTeam(f.away, x.home));
  return flipped ? { xgHome: x.xgAway, xgAway: x.xgHome } : { xgHome: x.xgHome, xgAway: x.xgAway };
}
