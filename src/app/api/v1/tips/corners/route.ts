import { cornerTips } from "@/server/corners";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/tips/corners: today's corner tips (total corners over/under a line) and the 30-day record. */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const r = await cornerTips(Date.now(), 30);
  const view = (t: (typeof r.today)[number]) => ({
    id: t.id, match: t.match, league: t.league, kickoff: t.startsAt, market: "total_corners", pick: t.pick, line: t.line,
    tip: `${t.pick === "over" ? "Over" : "Under"} ${t.line} corners`, chance: t.chance / 1000, result: t.result, corners: t.actual,
  });
  return json({
    tips: r.today.map(view),
    record: { days: 30, won: r.won, lost: r.lost, hitRate: r.won + r.lost ? r.won / (r.won + r.lost) : null },
    latest: r.recent.map(view),
    note: "Predictions, not guarantees. 18+.",
  });
}
