import { goldPrice } from "@/server/markets";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/markets/gold: gold per troy ounce and per gram in naira and US dollars, with the 24-hour change. */
export async function GET(request: Request) {
  const g = await guard(request, "markets");
  if (!g.ok) return g.res;
  const gold = await goldPrice();
  if (!gold) return json({ error: "The gold price isn't available right now. Try again shortly." }, 503);
  return json({ perOunce: { NGN: gold.ngn, USD: gold.usd }, perGram: { NGN: Math.round((gold.ngn / 31.1035) * 100) / 100, USD: Math.round((gold.usd / 31.1035) * 100) / 100 }, change24h: gold.change24h });
}
