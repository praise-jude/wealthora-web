import { nairaRates } from "@/server/markets";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/markets/rates: naira for one unit of USD, GBP, EUR, CAD, AED, CNY, ZAR, GHS, XOF and INR (mid-market). */
export async function GET(request: Request) {
  const g = await guard(request, "markets");
  if (!g.ok) return g.res;
  const fx = await nairaRates();
  if (!fx) return json({ error: "Rates aren't available right now. Try again shortly." }, 503);
  return json({ base: "NGN", updatedAt: new Date(fx.at).toISOString(), rates: Object.fromEntries(fx.rows.map((r) => [r.code, Math.round(r.ngn * 10_000) / 10_000])) });
}
