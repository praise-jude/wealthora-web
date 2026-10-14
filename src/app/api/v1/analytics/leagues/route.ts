import { leagueModel, MODEL_LEAGUES } from "@/server/engine";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/analytics/leagues: the leagues our model rates, with their codes, matches fitted and average goals. */
export async function GET(request: Request) {
  const g = await guard(request, "analytics");
  if (!g.ok) return g.res;
  const leagues = await Promise.all(
    MODEL_LEAGUES.map(async (l) => {
      const m = await leagueModel(l.fd).catch(() => null);
      return { code: l.fd, name: l.name, teams: m?.teams.size ?? 0, matchesFitted: m?.matches ?? 0, homeGoalsPerGame: m ? Math.round(m.cH * 100) / 100 : null, awayGoalsPerGame: m ? Math.round(m.cA * 100) / 100 : null, fittedAt: m ? new Date(m.fittedAt).toISOString() : null };
    }),
  );
  return json({ leagues });
}
