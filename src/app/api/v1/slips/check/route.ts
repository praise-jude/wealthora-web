import { checkSlip, type SlipPick } from "@/server/slipcheck";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * POST /api/v1/slips/check  {"picks": [{"home": "Arsenal", "away": "Chelsea", "date": "2026-10-18", "pick": "1"}, {"fixture": "<id>", "pick": "over2.5"}]}
 * or {"code": "K7M2QX"} (a Wealthora booking code). Up to 50 picks: each comes back won / lost / void / pending, with the score,
 * and the slip's overall status (won, lost, pending, void or incomplete when a pick couldn't be read).
 */
export async function POST(request: Request) {
  const g = await guard(request, "slipcheck");
  if (!g.ok) return g.res;
  const body = (await request.json().catch(() => null)) as { picks?: SlipPick[]; code?: string } | null;
  if (!body || typeof body !== "object") return json({ error: "Send a JSON body with picks or code." }, 400);
  const r = await checkSlip({ picks: Array.isArray(body.picks) ? body.picks : undefined, code: typeof body.code === "string" ? body.code : undefined });
  return r.ok ? json({ status: r.status, picks: r.picks }) : json({ error: r.error }, 400);
}
