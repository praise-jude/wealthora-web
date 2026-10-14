import { convertAmount } from "@/server/fx";
import { cryptoMarkets } from "@/server/markets";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/markets/convert?from=USD&to=NGN&amount=100: convert between any two of 160 currencies (ISO codes), or between
 * naira and a top-20 coin (from=BTC&to=NGN). Mid-market rates, for information.
 */
export async function GET(request: Request) {
  const g = await guard(request, "markets");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const from = (u.get("from") ?? "").toUpperCase(), to = (u.get("to") ?? "").toUpperCase();
  const amount = Number(u.get("amount") ?? "1");
  if (!/^[A-Z]{2,10}$/.test(from) || !/^[A-Z]{2,10}$/.test(to) || !Number.isFinite(amount) || amount < 0) return json({ error: "Give from=, to= (currency codes) and amount=." }, 400);
  const coins = await cryptoMarkets();
  const coin = (c: string) => coins?.find((x) => x.symbol === c);
  let result: number | null = null;
  if (coin(from) || coin(to)) {
    // Coins are priced in naira: go through NGN on the coin side.
    const inNgn = coin(from) ? amount * coin(from)!.price : await convertAmount(amount, from, "NGN");
    result = inNgn === null ? null : coin(to) ? inNgn / coin(to)!.price : await convertAmount(inNgn, "NGN", to);
  } else result = await convertAmount(amount, from, to);
  if (result === null) return json({ error: `Can't convert ${from} to ${to}.` }, 404);
  return json({ from, to, amount, result: Math.round(result * 1e8) / 1e8, rate: amount ? Math.round((result / amount) * 1e8) / 1e8 : null });
}
