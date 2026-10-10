import { tipsDay, tipsFor } from "@/server/aitips";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/tips[?day=YYYY-MM-DD]: the day's AI tips (default today, Lagos time). */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const q = new URL(request.url).searchParams.get("day");
  const day = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : tipsDay();
  const tips = await tipsFor(day);
  return json({
    day,
    tips: tips.map((t) => ({
      id: t.id, match: t.match, league: t.league, kickoff: t.startsAt, tip: t.label, chance: t.chance / 1000, odds: t.odds ? t.odds / 100 : null,
      expectedGoals: t.xg, reason: t.reason, result: t.result, score: t.score,
    })),
    note: "Predictions, not guarantees. 18+.",
  });
}
