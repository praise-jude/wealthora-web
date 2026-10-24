import { proRecord } from "@/server/aitips";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const r4 = (x: number | null) => (x === null ? null : Math.round(x * 10_000) / 10_000);

/**
 * GET /api/v1/pro-record[?days=1-90]: the graded AI Tips Pro record (default 60 days): win rate, money result at the odds shown,
 * withdrawn tips, and every finished Pro tip day by day. Only finished tips: today's Pro picks stay for Pro members.
 */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const q = Number(new URL(request.url).searchParams.get("days"));
  const days = Number.isInteger(q) && q >= 1 && q <= 90 ? q : 60;
  const r = await proRecord(days);
  const sum = (s: typeof r.all) => ({ tips: s.n, won: s.won, hitRate: r4(s.rate), roi: r4(s.roi) });
  return json({
    days, sinceRule: { since: r.rule.since, minChance: r.rule.line, ...sum(r.rule) }, all: sum(r.all), last7Days: sum(r.week), withdrawn: r.withdrawn,
    byDay: r.days.map((d) => ({
      day: d.day, won: d.won,
      tips: d.tips.map((t) => ({ match: t.match, league: t.league, tip: t.label, chance: t.chance, odds: t.odds ? t.odds / 100 : null, result: t.result, score: t.score })),
    })),
    note: "Predictions, not guarantees. 18+.",
  });
}
