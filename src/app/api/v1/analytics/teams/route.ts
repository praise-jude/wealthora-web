import { leagueModel, MODEL_LEAGUES } from "@/server/engine";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/**
 * GET /api/v1/analytics/teams?league=PL: every team's ratings from our model, strongest first. attack / defence are relative
 * to the league average (1.00): attack above 1 scores more, defence below 1 concedes less. form is the last 6 games against
 * the long-run expectation (1 = as expected). homeAdvantage is the team's own home boost relative to the league's.
 */
export async function GET(request: Request) {
  const g = await guard(request, "analytics");
  if (!g.ok) return g.res;
  const code = new URL(request.url).searchParams.get("league")?.toUpperCase() ?? "";
  const league = MODEL_LEAGUES.find((l) => l.fd === code);
  if (!league) return json({ error: `Give league= one of ${MODEL_LEAGUES.map((l) => l.fd).join(", ")} (see /api/v1/analytics/leagues).` }, 400);
  const m = await leagueModel(code).catch(() => null);
  if (!m) return json({ error: "Ratings for this league aren't ready yet. Try again later." }, 503);
  const teams = [...m.teams.entries()]
    .map(([name, t]) => ({ team: name, attack: r3(t.att), defence: r3(t.def), strength: r3(t.att / t.def), homeAdvantage: r3(t.hadv), form: { attack: r3(t.form.att), defence: r3(t.form.def) }, gamesRated: Math.round(t.games), lastPlayed: t.last ? new Date(t.last).toISOString() : null }))
    .sort((a, b) => b.strength - a.strength);
  return json({ league: { code, name: league.name }, fittedAt: new Date(m.fittedAt).toISOString(), teams });
}
