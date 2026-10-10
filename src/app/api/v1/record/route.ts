import { tipsRecord } from "@/server/aitips";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/record: AI Tips wins and losses over the last 30 days, and the latest graded tips. */
export async function GET(request: Request) {
  const g = await guard(request, "tips");
  if (!g.ok) return g.res;
  const r = await tipsRecord(30);
  return json({
    days: 30, won: r.won, lost: r.lost, hitRate: r.rate === null ? null : r.rate / 100,
    latest: r.recent.map((t) => ({ match: t.match, tip: t.label, result: t.result, score: t.score, kickoff: t.startsAt })),
  });
}
