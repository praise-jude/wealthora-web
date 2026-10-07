/**
 * Virtual Nations Cup: a 16-nation African football tournament that runs all day on the Virtual Football clock (one stage per
 * 3-minute round). Six stages: three group matchdays, quarter-finals, semi-finals and the final, so a new cup starts every 18
 * minutes with a fresh draw. Groups of four play each other once; the top two go through. Knockout matches are 90 minutes,
 * then penalties if level (bets on the result are on the 90 minutes).
 *
 * Everything here is pure: given the results of earlier stages it works out the next stage's fixtures and the tables. The
 * results themselves come from the server's secret (server/cup.ts).
 */
import { ROUND_MS, rng, type VMatch, type VResult } from "./virtual.ts";

export const STAGES = ["Group stage · Matchday 1", "Group stage · Matchday 2", "Group stage · Matchday 3", "Quarter-finals", "Semi-finals", "Final"];
export const CUP_ROUNDS = STAGES.length;

export const NATIONS: { name: string; att: number; def: number }[] = [
  { name: "Nigeria", att: 0.3, def: 0.2 }, { name: "Senegal", att: 0.28, def: 0.3 }, { name: "Morocco", att: 0.3, def: 0.32 }, { name: "Egypt", att: 0.22, def: 0.25 },
  { name: "Algeria", att: 0.2, def: 0.18 }, { name: "Ivory Coast", att: 0.25, def: 0.15 }, { name: "Cameroon", att: 0.15, def: 0.12 }, { name: "Ghana", att: 0.14, def: 0.1 },
  { name: "Tunisia", att: 0.05, def: 0.18 }, { name: "Mali", att: 0.08, def: 0.1 }, { name: "South Africa", att: 0.05, def: 0.05 }, { name: "DR Congo", att: 0.06, def: 0.04 },
  { name: "Burkina Faso", att: 0.0, def: 0.05 }, { name: "Cape Verde", att: -0.05, def: 0.02 }, { name: "Guinea", att: -0.04, def: -0.02 }, { name: "Zambia", att: -0.08, def: -0.05 },
];
const byName = new Map(NATIONS.map((n) => [n.name, n]));

/** Global round r → which cup (t) and which stage (0–5). Same 3-minute rounds as Virtual Football. */
export const cupOf = (r: number) => ({ t: Math.floor(r / CUP_ROUNDS), stage: ((r % CUP_ROUNDS) + CUP_ROUNDS) % CUP_ROUNDS });
export const roundOf = (t: number, stage: number) => t * CUP_ROUNDS + stage;
export const cupRoundAt = (now: number) => Math.floor(now / ROUND_MS);

/** The four groups of cup t (letters A–D), drawn the same way everywhere. */
export function groupsFor(t: number): string[][] {
  const r = rng(Math.imul((t | 0) + 4243, 0x2c1b3c6d));
  const order = NATIONS.map((n) => n.name);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return [0, 1, 2, 3].map((g) => order.slice(g * 4, g * 4 + 4));
}

/** Expected goals on neutral ground. */
const pairing = (id: string, home: string, away: string): VMatch => {
  const h = byName.get(home)!, a = byName.get(away)!;
  return { id, home, away, lh: 1.25 * Math.exp(h.att - a.def), la: 1.25 * Math.exp(a.att - h.def) };
};

export type CupResult = VResult & { pens?: { home: number; away: number } };
export type TableRow = { team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number };

/** Group tables after the given group matchdays' results (results[s][i] for matchday s). Ties: points, goal difference, goals, then the draw order. */
export function tables(t: number, results: CupResult[][]): TableRow[][] {
  return groupsFor(t).map((g, gi) => {
    const rows = new Map(g.map((team) => [team, { team, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
    results.slice(0, 3).forEach((day, s) => {
      groupDay(t, s).forEach((m, i) => {
        if (Math.floor(i / 2) !== gi || !day[i]) return;
        const res = day[i]!, h = rows.get(m.home)!, a = rows.get(m.away)!;
        h.p++; a.p++; h.gf += res.home; h.ga += res.away; a.gf += res.away; a.ga += res.home;
        if (res.home > res.away) { h.w++; a.l++; h.pts += 3; } else if (res.home < res.away) { a.w++; h.l++; a.pts += 3; } else { h.d++; a.d++; h.pts++; a.pts++; }
      });
    });
    return [...rows.values()].sort((x, y) => y.pts - x.pts || y.gf - y.ga - (x.gf - x.ga) || y.gf - x.gf || g.indexOf(x.team) - g.indexOf(y.team));
  });
}

/** Group matchday s (0–2): each group plays two matches (1v2 3v4, 1v3 2v4, 1v4 2v3). */
function groupDay(t: number, s: number): VMatch[] {
  const pairs = [[[0, 1], [2, 3]], [[0, 2], [1, 3]], [[0, 3], [1, 2]]][s]!;
  return groupsFor(t).flatMap((g, gi) => pairs.map(([x, y], k) => pairing(`c${t}-${s}-${gi * 2 + k}`, g[x!]!, g[y!]!)));
}

/** Who goes through from a knockout match: the 90-minute winner, else the penalty winner. */
export const winnerOf = (m: VMatch, r: CupResult) => (r.home > r.away || (r.home === r.away && (r.pens?.home ?? 0) > (r.pens?.away ?? 0)) ? m.home : m.away);

/**
 * The matches of stage s of cup t. Knockout stages need the earlier stages' results: `earlier[s]` = results of stage s.
 * Returns [] if a needed result is missing.
 */
export function stageMatches(t: number, s: number, earlier: CupResult[][]): VMatch[] {
  if (s < 3) return groupDay(t, s);
  if (s === 3) {
    if (earlier.length < 3 || earlier.slice(0, 3).some((d) => d.length < 8)) return [];
    const tb = tables(t, earlier);
    const [A, B, C, D] = tb as [TableRow[], TableRow[], TableRow[], TableRow[]];
    return [[A[0], B[1]], [B[0], A[1]], [C[0], D[1]], [D[0], C[1]]].map(([x, y], i) => pairing(`c${t}-3-${i}`, x!.team, y!.team));
  }
  const prev = stageMatches(t, s - 1, earlier);
  const res = earlier[s - 1];
  if (!prev.length || !res || res.length < prev.length) return [];
  const through = prev.map((m, i) => winnerOf(m, res[i]!));
  return Array.from({ length: through.length / 2 }, (_, i) => pairing(`c${t}-${s}-${i}`, through[i * 2]!, through[i * 2 + 1]!));
}
