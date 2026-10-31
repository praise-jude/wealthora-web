import { tipsRecord } from "@/server/aitips";
import { allTipsRecord } from "@/server/tipsboard";
import { engineBacktest, engineRecord } from "@/server/engine";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;

/** GET /api/v1/record: AI Tips wins and losses over the last 30 days, and the latest graded tips. */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const [r, all] = await Promise.all([tipsRecord(30), allTipsRecord(30)]);
  const [live, bt] = await Promise.all([engineRecord(90).catch(() => null), engineBacktest().catch(() => null)]);
  const acc = (a: { matches: number; logLoss: number; brier: number; hitRate: number } | null | undefined) => a && { matches: a.matches, logLoss: r4(a.logLoss), brier: r4(a.brier), hitRate: r4(a.hitRate) };
  return json({
    engine: {
      // Every upcoming match's prediction is stored before kick-off and graded after: bookmakers vs our model vs the published blend.
      live: live && { days: live.days, matches: live.matches, published: acc(live.blend), bookmakers: acc(live.market), model: acc(live.model), valuePicks: { picks: live.value.picks, won: live.value.won, profitUnits: r4(live.value.profitUnits), roi: live.value.roi === null ? null : r4(live.value.roi) } },
      // Walk-forward test on past seasons: the model only saw matches before each week it predicted.
      backtest: bt && { matches: bt.matches, hitRate: r4(bt.hitRate), baseHitRate: r4(bt.baseHitRate), logLoss: r4(bt.logLoss), baseLogLoss: r4(bt.baseLogLoss), brier: r4(bt.brier), baseBrier: r4(bt.baseBrier), updated: bt.at },
    },
    days: 30, won: r.won, lost: r.lost, hitRate: r.rate === null ? null : r.rate / 100,
    // Everything the AI predicts: match, first-half and corner tips (won, lost and hitRate above are match tips).
    allTips: { won: all.won, lost: all.lost, hitRate: all.rate === null ? null : all.rate / 100, byType: all.parts.map((p) => ({ type: p.name, won: p.won, lost: p.lost, hitRate: p.rate === null ? null : p.rate / 100 })) },
    latest: r.recent.map((t) => ({ match: t.match, tip: t.label, result: t.result, score: t.score, kickoff: t.startsAt })),
  });
}
