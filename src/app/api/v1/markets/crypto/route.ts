import { cryptoMarkets } from "@/server/markets";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/markets/crypto: the 20 biggest coins priced in naira, with 24-hour change and market cap. */
export async function GET(request: Request) {
  const g = await guard(request, "markets");
  if (!g.ok) return g.res;
  const coins = await cryptoMarkets();
  if (!coins) return json({ error: "Prices aren't available right now. Try again shortly." }, 503);
  return json({ currency: "NGN", coins: coins.map((c) => ({ id: c.id, symbol: c.symbol, name: c.name, price: c.price, change24h: c.change24h, marketCap: c.marketCap, rank: c.rank })) });
}
