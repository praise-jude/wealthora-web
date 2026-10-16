import { SPORTS } from "@/lib/betting";
import { listOpenFixtures } from "@/server/betting";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/sports/list: every sport and league on offer now, with how many matches each has (live ones counted apart). */
export async function GET(request: Request) {
  const g = await guard(request, "sports");
  if (!g.ok) return g.res;
  const rows = await listOpenFixtures();
  const by = new Map<string, Map<string, { matches: number; live: number }>>();
  for (const f of rows) {
    const leagues = by.get(f.sport) ?? new Map();
    const c = leagues.get(f.league) ?? { matches: 0, live: 0 };
    c.matches++;
    if (f.live) c.live++;
    leagues.set(f.league, c);
    by.set(f.sport, leagues);
  }
  const order = (s: string) => ((SPORTS as readonly string[]).indexOf(s) + 100) % 100;
  return json({
    sports: [...by.entries()]
      .sort((a, b) => order(a[0]) - order(b[0]))
      .map(([sport, leagues]) => ({ sport, matches: [...leagues.values()].reduce((a, c) => a + c.matches, 0), leagues: [...leagues.entries()].map(([league, c]) => ({ league, ...c })) })),
    supported: SPORTS,
  });
}
