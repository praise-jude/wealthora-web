import "server-only";
import { listAll, Q } from "./appwrite";

/**
 * The public scoreboard on /tips: everything the AI predicts counted together: match tips (free and Pro), first-half tips and corner
 * tips. Wins and losses only; void tips (match called off, no half-time score) and tips withdrawn before kick-off count for nothing.
 * Corner tips join a few days after each match, when the corner counts are published.
 */
export type BoardKind = "Match" | "First half" | "Corners";
export type BoardRow = { id: string; kind: BoardKind; label: string; match: string; result: string; score: string | null; startsAt: string };

type Main = { won: number; lost: number; recent: { id: string; label: string; match: string; result: string; score: string | null; startsAt: string }[] };
type Half = { won: number; lost: number; recent: { id: string; label: string; match: string; result: string; ht: string | null; startsAt: string }[] };
type Corner = { won: number; lost: number; recent: { id: string; line: number; pick: string; match: string; result: string; actual: number | null; startsAt: string }[] };

const decided = (r: string) => r === "won" || r === "lost";
const rateOf = (won: number, lost: number) => (won + lost ? Math.round((won / (won + lost)) * 100) : null);

export function predictionBoard(main: Main, half: Half, corners: Corner) {
  const won = main.won + half.won + corners.won, lost = main.lost + half.lost + corners.lost;
  const part = (name: BoardKind, x: { won: number; lost: number }) => ({ name, won: x.won, lost: x.lost, rate: rateOf(x.won, x.lost) });
  // A few of each kind, so corner results (which arrive days late) aren't pushed off the list by newer match tips.
  const rows: BoardRow[] = [
    ...main.recent.filter((t) => decided(t.result)).slice(0, 8).map((t): BoardRow => ({ id: t.id, kind: "Match", label: t.label, match: t.match, result: t.result, score: t.score, startsAt: t.startsAt })),
    ...half.recent.filter((t) => decided(t.result)).slice(0, 4).map((t): BoardRow => ({ id: t.id, kind: "First half", label: t.label, match: t.match, result: t.result, score: t.ht ? `HT ${t.ht}` : null, startsAt: t.startsAt })),
    ...corners.recent.filter((t) => decided(t.result)).slice(0, 4).map((t): BoardRow => ({ id: t.id, kind: "Corners", label: `${t.pick === "under" ? "Under" : "Over"} ${t.line} corners`, match: t.match, result: t.result, score: t.actual != null ? `${t.actual} corners` : null, startsAt: t.startsAt })),
  ];
  return {
    won, lost, rate: rateOf(won, lost),
    parts: [part("Match", main), part("First half", half), part("Corners", corners)],
    recent: rows.sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
  };
}

/** One day's graded first-half and corner tips, for the "share our results" message. */
export async function sideTipsOn(day: string) {
  const count = async (table: string) => {
    const rows = await listAll<{ result: string }>(table, [Q.equal("day", day), Q.equal("result", ["won", "lost"]), Q.limit(50)]);
    return { n: rows.length, won: rows.filter((t) => t.result === "won").length };
  };
  const [half, corners] = await Promise.all([count("half_tips"), count("corner_tips")]);
  return { half, corners };
}
