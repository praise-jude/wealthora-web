import "server-only";
import { ttl } from "./appwrite";
import { clubColours, sameTeam } from "./freefeed";
import { fallbackKit, leagueFlag, nationFlag, parseClubColours } from "@/lib/teamlook";
import type { TeamLook } from "@/components/TeamMark";

/** Sports where players, not teams, take part: they get no jersey (their initials show instead). */
const SOLO = new Set(["Tennis", "MMA", "Boxing"]);

/**
 * Flags and jerseys for a list of matches: national teams get their flag, football clubs a jersey in their real colours
 * (football-data.org's club colours, matched by name), other teams a jersey in colours fixed per name.
 */
export async function looksFor(fixtures: { id: string; sport: string; league: string; home: string; away: string }[]) {
  const cc = await ttl("clubColours", 10 * 60_000, clubColours).catch(() => ({ at: {}, teams: {} }));
  const known = Object.entries(cc.teams);
  const kitOf = (sport: string, name: string): [string, string] | null => {
    if (SOLO.has(sport)) return null;
    if (sport === "Football") {
      let best: [number, string] | null = null;
      for (const [n, colours] of known) {
        const s = sameTeam(name, n);
        if (s >= 0.6 && (!best || s > best[0])) best = [s, colours];
      }
      const parsed = best ? parseClubColours(best[1]) : null;
      if (parsed) return parsed;
    }
    return fallbackKit(name);
  };
  const look = (sport: string, name: string): TeamLook => {
    const flag = nationFlag(name);
    return flag ? { flag } : { kit: kitOf(sport, name) };
  };
  return new Map(fixtures.map((f) => [f.id, { league: leagueFlag(f.league), home: look(f.sport, f.home), away: look(f.sport, f.away) }]));
}
