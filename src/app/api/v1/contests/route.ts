import { createContest, myContests } from "@/server/contests";
import { guard, json, preflight } from "../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/contests: your contests (status, players, page address). */
export async function GET(request: Request) {
  const g = await guard(request, "contests");
  if (!g.ok) return g.res;
  return json({ contests: (await myContests(g.auth.userId)).filter((c) => c.test === g.auth.test) });
}

/**
 * POST /api/v1/contests {"title": "Weekend Predict & Win", "brand": "Cool FM", "prize": "₦20,000 airtime to the top scorer", "matches": 10}
 * Starts a free contest with the 10 soonest football matches (or "fixtures": [ids] of your choice, 3 to 15). Players enter at the
 * returned url (share it) or through POST /api/v1/contests/{id}/entries. Picks close at the first kick-off; scoring is automatic.
 */
export async function POST(request: Request) {
  const g = await guard(request, "contests");
  if (!g.ok) return g.res;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return json({ error: "Send a JSON body with title and brand." }, 400);
  const r = await createContest(g.auth.userId, body, { plan: g.auth.account.subs.contests?.plan ?? "contests_starter", test: g.auth.test });
  return r.ok ? json({ contest: r.contest }, 201) : json({ error: r.error }, r.status);
}
