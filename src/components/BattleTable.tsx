import type { BattleRow } from "@/server/battle";
import { MIN_PICKS } from "@/server/battle";

/** The week's Tipster Battle leaderboard. */
export function BattleTable({ rows, me }: { rows: BattleRow[]; me?: string }) {
  if (!rows.length) return <p className="m-0 text-sm text-muted">No picks yet this week. Be the first!</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card">
      <table className="w-full text-sm">
        <thead className="bg-field text-xs text-muted">
          <tr>
            <th className="px-3 py-2 text-left font-semibold">#</th>
            <th className="px-3 py-2 text-left font-semibold">Tipster</th>
            <th className="px-3 py-2 text-right font-semibold">Won</th>
            <th className="px-3 py-2 text-right font-semibold">Points</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 20).map((r, i) => (
            <tr key={r.userId} className={`border-t border-line ${r.userId === me ? "bg-orange-tint" : ""}`}>
              <td className="px-3 py-2 font-bold">{i + 1}</td>
              <td className="px-3 py-2">
                {r.name}
                {r.userId === me ? " (you)" : ""}
                {r.picks < MIN_PICKS && <span className="ml-1 text-xs text-muted">· needs {MIN_PICKS - r.picks} more</span>}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {r.won}/{r.picks}
              </td>
              <td className={`px-3 py-2 text-right font-extrabold tabular-nums ${r.points >= 0 ? "text-success" : "text-danger"}`}>{r.points}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
