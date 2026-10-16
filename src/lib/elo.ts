/**
 * Our own winner odds for two-way sports (basketball, ice hockey, American football, tennis), from Elo ratings built on the
 * results our sportsbook has settled. Every team starts at 1500; each result moves both sides by K × (actual − expected).
 * A sport's ratings only price a match once both sides have enough games in our history (ELO_MIN_GAMES), so until then the
 * bookmaker odds are used. MMA and boxing are left out: fighters meet too rarely for ratings to learn anything.
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { OWN_MAX_ODDS } from "./ownodds.ts";

export type EloGame = { sport: string; league: string; home: string; away: string; hs: number; as: number; at: number };
export type EloTable = { ratings: Map<string, { r: number; n: number }>; games: number };

/** Per sport: rating step K and home advantage in Elo points (tennis: none, the "home" player is just listed first). */
export const ELO_SPORTS: Record<string, { k: number; home: number }> = {
  Basketball: { k: 20, home: 70 },
  "Ice Hockey": { k: 10, home: 35 },
  "American Football": { k: 20, home: 50 },
  Tennis: { k: 32, home: 0 },
};
/** Games each side needs in our history before we price their match ourselves. */
export const ELO_MIN_GAMES = 10;
/** A rating gap is pulled in this much toward even (Elo is over-confident on few games). */
const SHRINK = 0.85;

/** Which ratings a match belongs to: tennis is one table per tour (ATP / WTA) across tournaments, otherwise one per league. */
export const eloGroup = (sport: string, league: string) => (sport === "Tennis" ? `Tennis:${/wta/i.test(league) ? "WTA" : "ATP"}` : `${sport}:${league}`);

/** Ratings for every group, from games in time order. Draws (rare: some hockey or NFL ties) count as half a win each. */
export function fitElo(games: EloGame[]): Map<string, EloTable> {
  const out = new Map<string, EloTable>();
  for (const g of [...games].sort((a, b) => a.at - b.at)) {
    const cfg = ELO_SPORTS[g.sport];
    if (!cfg || g.home === g.away) continue;
    const key = eloGroup(g.sport, g.league);
    const t = out.get(key) ?? { ratings: new Map(), games: 0 };
    const h = t.ratings.get(g.home) ?? { r: 1500, n: 0 }, a = t.ratings.get(g.away) ?? { r: 1500, n: 0 };
    const exp = 1 / (1 + 10 ** (-(h.r + cfg.home - a.r) / 400));
    const act = g.hs > g.as ? 1 : g.hs < g.as ? 0 : 0.5;
    const d = cfg.k * (act - exp);
    t.ratings.set(g.home, { r: h.r + d, n: h.n + 1 });
    t.ratings.set(g.away, { r: a.r - d, n: a.n + 1 });
    t.games++;
    out.set(key, t);
  }
  return out;
}

/** The home side's chance to win, or null when either side has too few games. */
export function eloChance(tables: Map<string, EloTable>, sport: string, league: string, home: string, away: string): number | null {
  const cfg = ELO_SPORTS[sport];
  const t = tables.get(eloGroup(sport, league));
  if (!cfg || !t) return null;
  const h = t.ratings.get(home), a = t.ratings.get(away);
  if (!h || !a || h.n < ELO_MIN_GAMES || a.n < ELO_MIN_GAMES) return null;
  return 1 / (1 + 10 ** (-((h.r + cfg.home - a.r) * SHRINK) / 400));
}

/** Winner prices ("ml:home" / "ml:away", odds x100) with our margin, or {} when one side is too big a favourite. */
export function eloPrices(pHome: number, marginPct: number): Record<string, number> {
  const m = 1 + Math.max(0, marginPct) / 100;
  if (!(pHome > 0.06 && pHome < 0.94)) return {};
  const price = (p: number) => Math.min(OWN_MAX_ODDS, Math.floor(100 / (p * m)));
  const h = price(pHome), a = price(1 - pHome);
  return h >= 101 && a >= 101 ? { "ml:home": h, "ml:away": a } : {};
}
