import { BANKS, holidays, nairaInWords, STATES, stateOf } from "@/lib/nigeria";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * Nigeria Data Pack: GET /api/v1/nigeria/{op}.
 *   states                       the 36 states and the FCT: capital, zone, number of LGAs
 *   lgas?state=Lagos             a state's local government areas
 *   banks                        banks and their CBN codes
 *   holidays?year=2027           public holidays that can be worked out in advance
 *   words?amount=1250.50         a naira amount in words
 */
export async function GET(request: Request, { params }: { params: Promise<{ op: string }> }) {
  const g = await guard(request, "ngdata");
  if (!g.ok) return g.res;
  const op = (await params).op, u = new URL(request.url).searchParams;
  if (op === "states") return json({ states: STATES.map((s) => ({ name: s.name, capital: s.capital, zone: s.zone, lgas: s.lgas.length })) });
  if (op === "banks") return json({ banks: BANKS });
  if (op === "lgas") {
    const s = stateOf(u.get("state") ?? "");
    return s ? json({ state: s.name, lgas: s.lgas }) : json({ error: "Unknown state. See /api/v1/nigeria/states." }, 400);
  }
  if (op === "holidays") {
    const year = Number(u.get("year") ?? new Date().getUTCFullYear());
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return json({ error: "Give ?year=2027 (2000 to 2100)." }, 400);
    return json({ year, holidays: holidays(year), note: "Eid and Id el Maulud follow the moon and are announced by the Federal Government, so they aren't listed. Replacement days after a weekend holiday are announced too." });
  }
  if (op === "words") {
    const raw = u.get("amount") ?? "";
    const words = raw.trim() ? nairaInWords(Number(raw)) : null;
    return words ? json({ amount: Number(raw), words }) : json({ error: "Give ?amount=1250.50 (0 or more)." }, 400);
  }
  return json({ error: "Unknown operation. Use states, lgas, banks, holidays or words." }, 404);
}
