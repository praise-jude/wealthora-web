/**
 * Tune the team-strength model's settings on past results (walk-forward, so every prediction only knew earlier matches).
 * Coordinate search on the TRAIN season, then the winner is checked on the later VALIDATION season it never saw. Read-only:
 * it prints the result; the chosen values are then written into src/lib/ratings.ts by hand.
 *   node scripts/tune-model.ts
 */
import "./load-env.ts";
import { sql } from "../src/server/sql.ts";
import { tableName } from "../src/server/appwrite.ts";
import { backtest, type FitOptions, type PastMatch } from "../src/lib/ratings.ts";

const TRAIN_FROM = Date.UTC(2025, 6, 1), SPLIT = Date.UTC(2026, 6, 1);
const rows = (await sql<{ comp: string; home: string; away: string; hg: number; ag: number; at: string | Date }>(`SELECT comp, home, away, hg, ag, at FROM ${tableName("match_history")}`, [])).rows;
const leagues = new Map<string, PastMatch[]>();
for (const m of rows) {
  const a = leagues.get(m.comp) ?? [];
  a.push({ home: m.home, away: m.away, hg: Number(m.hg), ag: Number(m.ag), at: new Date(m.at).getTime() });
  leagues.set(m.comp, a);
}
/** Average log loss over all leagues: TRAIN = test matches in [TRAIN_FROM, SPLIT), VALID = test matches from SPLIT on. */
function score(opt: FitOptions, part: "train" | "valid") {
  let n = 0, ll = 0, hit = 0;
  for (const ms of leagues.values()) {
    const data = part === "train" ? ms.filter((m) => m.at < SPLIT) : ms;
    const b = backtest(data, part === "train" ? TRAIN_FROM : SPLIT, opt);
    n += b.matches; ll += b.logLoss * b.matches; hit += b.hitRate * b.matches;
  }
  return { n, ll: ll / n, hit: hit / n };
}

const grid: Record<keyof Required<Pick<FitOptions, "halfLifeDays" | "priorGames" | "formWeight" | "hadvWeight" | "rho">>, number[]> = {
  halfLifeDays: [120, 180, 240, 330, 450],
  priorGames: [2, 4, 6, 9],
  formWeight: [0, 0.5, 1],
  hadvWeight: [0, 0.5, 1],
  rho: [-0.13, -0.1, -0.07, -0.04, 0],
};
const current: FitOptions = { halfLifeDays: 240, priorGames: 9, formWeight: 0, hadvWeight: 0.5, rho: -0.07 };
let best = { ...current };
let bestScore = score(best, "train").ll;
console.log(`current settings, train log loss ${bestScore.toFixed(4)}`);
for (let round = 1; round <= 2; round++) {
  for (const [k, values] of Object.entries(grid) as [keyof typeof grid, number[]][]) {
    for (const v of values) {
      if (best[k] === v) continue;
      const trial = { ...best, [k]: v };
      const s = score(trial, "train").ll;
      if (s < bestScore - 1e-5) {
        bestScore = s;
        best = trial;
        console.log(`  round ${round}: ${k} = ${v} → train ${s.toFixed(4)}`);
      }
    }
  }
}
const vc = score(current, "valid"), vb = score(best, "valid"), tc = score(current, "train");
console.log("\nbest settings:", JSON.stringify(best));
console.log(`TRAIN  (${tc.n} matches): current ${tc.ll.toFixed(4)} → best ${bestScore.toFixed(4)}`);
console.log(`VALID  (${vc.n} matches, never seen in tuning): current ${vc.ll.toFixed(4)} (hit ${(vc.hit * 100).toFixed(1)}%) → best ${vb.ll.toFixed(4)} (hit ${(vb.hit * 100).toFixed(1)}%)`);
console.log(vb.ll < vc.ll - 0.002 ? "VERDICT: better on unseen matches — adopt." : vb.ll < vc.ll ? "VERDICT: only marginally better on unseen matches." : "VERDICT: not better on unseen matches — keep current.");
process.exit(0);
