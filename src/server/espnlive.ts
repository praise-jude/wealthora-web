/**
 * Live scores for the football leagues football-data.org's free plan doesn't cover (Europa League, Conference League, Serie B,
 * League One, …), from ESPN's public scoreboard (free, no key). Added 10 Dec 2026 at the owner's request ("add live odds").
 *
 * Used only to move the live odds (score + match clock) and to close betting at full time. Results and settlement still come
 * from the normal results feed, never from here. If ESPN stops answering, or a match can't be found on it, that match's odds are
 * suspended until the score is back (live.ts), so nothing is ever priced from a stale score.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { sameTeam } from "./freefeed.ts";

/** Our league name → ESPN's scoreboard slug. */
export const ESPN_LEAGUES: Record<string, string> = {
  "Europa League": "uefa.europa",
  "Conference League": "uefa.europa.conf",
  "Serie B": "ita.2",
  "La Liga 2": "esp.2",
  "League One (England)": "eng.3",
  "League Two (England)": "eng.4",
  "National League (England)": "eng.5",
  "2. Bundesliga": "ger.2",
  "Ligue 2": "fra.2",
  "Turkish Süper Lig": "tur.1",
  "Scottish Premiership": "sco.1",
  "Scottish Championship": "sco.2",
  "Greek Super League": "gre.1",
  "Belgian Pro League": "bel.1",
};
export const espnSlug = (league: string): string | null => ESPN_LEAGUES[league] ?? null;

export type EspnMatch = {
  id: string;
  ko: number;
  home: string[];
  away: string[];
  hs: number;
  as: number;
  /** pre = not started, in = being played (half-time included), post = over (or abandoned/postponed). */
  state: "pre" | "in" | "post";
  halftime: boolean;
  /** Minute from ESPN's match clock (0–90; extra time counts as 90). */
  minute: number;
  note: string;
};

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, "");

type Raw = {
  events?: {
    id: string;
    date: string;
    status?: { clock?: number; displayClock?: string; period?: number; type?: { name?: string; state?: string } };
    competitions?: { competitors?: { homeAway: string; score?: string; team?: { displayName?: string; shortDisplayName?: string; name?: string } }[] }[];
  }[];
};

/** One league's matches for yesterday and today (UTC), or null when ESPN didn't answer. */
export async function espnScoreboard(slug: string, now = Date.now()): Promise<EspnMatch[] | null> {
  const out: EspnMatch[] = [];
  for (const day of [ymd(now - 86_400_000), ymd(now)]) {
    let j: Raw;
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${slug}/scoreboard?dates=${day}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return null;
      j = (await res.json()) as Raw;
    } catch {
      return null;
    }
    for (const e of j.events ?? []) {
      const c = e.competitions?.[0]?.competitors ?? [];
      const h = c.find((x) => x.homeAway === "home"), a = c.find((x) => x.homeAway === "away");
      if (!h || !a) continue;
      const names = (x: typeof h) => [x.team?.displayName, x.team?.shortDisplayName, x.team?.name].filter((n): n is string => Boolean(n));
      const st = e.status?.type ?? {};
      const halftime = st.name === "STATUS_HALFTIME";
      const minute = halftime ? 45 : Math.min(90, Math.max(0, Math.floor((e.status?.clock ?? 0) / 60)));
      out.push({
        id: e.id,
        ko: Date.parse(e.date),
        home: names(h),
        away: names(a),
        hs: Number(h.score ?? 0) || 0,
        as: Number(a.score ?? 0) || 0,
        state: st.state === "in" ? "in" : st.state === "post" ? "post" : "pre",
        halftime,
        minute,
        note: halftime ? "HT" : e.status?.displayClock || `${Math.max(1, minute)}'`,
      });
    }
  }
  return out;
}

/** Our fixture's match on ESPN: kick-off within 3 hours and both team names alike; null when unsure. */
export function findEspnMatch(f: { home: string; away: string; starts_at: string }, list: EspnMatch[]): EspnMatch | null {
  const ko = Date.parse(f.starts_at);
  const best = (ours: string, theirs: string[]) => Math.max(0, ...theirs.map((t) => sameTeam(ours, t)));
  const cands = list
    .filter((m) => Math.abs(m.ko - ko) < 3 * 3_600_000)
    .map((m) => {
      const h = best(f.home, m.home), a = best(f.away, m.away);
      return { m, ok: h >= 0.5 && a >= 0.5, s: h + a };
    })
    .filter((c) => c.ok)
    .sort((x, y) => y.s - x.s);
  return cands.length && (cands.length === 1 || cands[0]!.s > cands[1]!.s) ? cands[0]!.m : null;
}
