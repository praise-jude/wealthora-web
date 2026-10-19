import { halfTips } from "@/server/halftips";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/tips/first-half: today's first-half tips (half-time result, first-half goals) and the 30-day record. */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const r = await halfTips(Date.now(), 30);
  return json({
    tips: r.today.map((t) => ({ id: t.id, match: t.match, league: t.league, kickoff: t.startsAt, tip: t.label, chance: t.chance / 1000, result: t.result, halfTime: t.ht })),
    record: { days: 30, won: r.won, lost: r.lost, hitRate: r.won + r.lost ? r.won / (r.won + r.lost) : null },
    note: "Predictions, not guarantees. 18+.",
  });
}
