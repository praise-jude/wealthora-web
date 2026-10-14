import type { Metadata } from "next";
import Link from "next/link";
import { FaBell, FaBolt } from "react-icons/fa6";
import { NairaConverter } from "@/components/NairaConverter";
import { site } from "@/lib/site";
import { getCurrentUser } from "@/server/auth";
import { cryptoMarkets, goldPrice, nairaRates } from "@/server/markets";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Dollar to naira today, Bitcoin price in naira and gold",
  description: "Live naira exchange rates (dollar, pound, euro, CAD and more), the top 20 crypto prices in naira and the gold price, with a naira converter and free price alerts.",
  alternates: { canonical: `${site.url}/markets` },
};

const naira = (n: number) => `₦${n.toLocaleString("en-US", { minimumFractionDigits: n < 100 ? 2 : 0, maximumFractionDigits: n < 100 ? 2 : 0 })}`;
const compact = (n: number) => `₦${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;
function Change({ v }: { v: number | null }) {
  if (v === null) return <span className="text-muted">–</span>;
  return <span className={v >= 0 ? "text-success" : "text-danger"}>{`${v >= 0 ? "▲" : "▼"} ${Math.abs(v).toFixed(2)}%`}</span>;
}
const th = "px-3 py-2 font-semibold";

export default async function MarketsPage() {
  const [coins, fx, gold, viewer] = await Promise.all([cryptoMarkets(), nairaRates(), goldPrice(), getCurrentUser().catch(() => null)]);
  const usd = fx?.rows.find((r) => r.code === "USD");
  const units = [
    ...(fx?.rows ?? []).map((r) => ({ code: r.code, label: `${r.flag} ${r.code} · ${r.name}`, ngn: r.ngn })),
    ...(coins ?? []).slice(0, 10).map((c) => ({ code: c.symbol, label: `${c.symbol} · ${c.name}`, ngn: c.price })),
    ...(gold ? [{ code: "XAU", label: "Gold · troy ounce", ngn: gold.ngn }] : []),
  ];
  const alertHref = viewer ? "/dashboard/markets" : "/sign-up";
  const updated = fx ? new Date(fx.at).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Naira markets today</h1>
          <p className="m-0 max-w-2xl text-body">
            {usd ? (
              <>
                <strong>$1 = {naira(usd.ngn)}</strong> at the market rate.{" "}
              </>
            ) : null}
            Exchange rates, the top crypto coins and gold, all in naira. Set a free alert and we&apos;ll tell you when a price gets where you want it.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Link href={alertHref} prefetch={false} className="inline-flex h-11 items-center gap-2 rounded-xl bg-orange px-5 font-bold text-white no-underline hover:bg-blue">
              <FaBell aria-hidden /> {viewer ? "Set a price alert" : "Create free account for price alerts"}
            </Link>
            <Link href="/dashboard/bills" prefetch={false} className="inline-flex h-11 items-center gap-2 rounded-xl bg-yellow-300 px-5 font-extrabold text-black no-underline hover:bg-yellow-200">
              <FaBolt aria-hidden /> Pay bills
            </Link>
          </div>
        </div>

        {units.length > 0 && <NairaConverter units={units} />}

        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <div className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">Exchange rates to naira</h2>
            {!fx ? (
              <p className="m-0 text-sm text-muted">Rates are loading. Check back in a minute.</p>
            ) : (
              <div className="overflow-hidden rounded-xl border border-line bg-card">
                <table className="w-full text-sm">
                  <thead className="bg-field text-xs text-muted">
                    <tr>
                      <th className={`${th} text-left`}>Currency</th>
                      <th className={`${th} text-right`}>1 unit</th>
                      <th className={`${th} text-right`}>₦1,000 buys</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fx.rows.map((r) => (
                      <tr key={r.code} className="border-t border-line">
                        <td className="px-3 py-2">
                          <span aria-hidden>{r.flag}</span> <strong>{r.code}</strong> <span className="text-muted">{r.name}</span>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{naira(r.ngn)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-muted">{(1000 / r.ngn).toLocaleString("en-US", { maximumFractionDigits: 2 })} {r.code}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="m-0 text-xs text-muted">
              Mid-market rate{updated ? `, updated ${updated}` : ""}. The street (parallel) rate is often higher; banks and bureaux add a spread.
            </p>

            {gold && (
              <div className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4">
                <h2 className="m-0 text-lg font-extrabold">🥇 Gold</h2>
                <p className="m-0 text-2xl font-extrabold tabular-nums">
                  {naira(gold.ngn)} <span className="text-sm font-semibold text-muted">per troy ounce (${gold.usd.toLocaleString("en-US")})</span>
                </p>
                <p className="m-0 text-sm">
                  24 h: <Change v={gold.change24h} /> · about {naira(gold.ngn / 31.1035)} per gram
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">Top 20 crypto in naira</h2>
            {!coins ? (
              <p className="m-0 text-sm text-muted">Prices are loading. Check back in a minute.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line bg-card">
                <table className="w-full text-sm">
                  <thead className="bg-field text-xs text-muted">
                    <tr>
                      <th className={`${th} text-left`}>Coin</th>
                      <th className={`${th} text-right`}>Price</th>
                      <th className={`${th} text-right`}>24 h</th>
                      <th className={`${th} hidden text-right sm:table-cell`}>Market cap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coins.map((c) => (
                      <tr key={c.id} className="border-t border-line">
                        <td className="px-3 py-2">
                          <span className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {c.image && <img src={c.image} alt="" width={20} height={20} loading="lazy" className="size-5 rounded-full" />}
                            <strong>{c.symbol}</strong> <span className="hidden text-muted sm:inline">{c.name}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-bold tabular-nums">{naira(c.price)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          <Change v={c.change24h} />
                        </td>
                        <td className="hidden px-3 py-2 text-right tabular-nums text-muted sm:table-cell">{c.marketCap ? compact(c.marketCap) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="m-0 text-xs text-muted">Prices from CoinGecko, refreshed every 2 minutes. Crypto prices move fast and can fall sharply.</p>
          </div>
        </div>

        <p className="m-0 text-xs leading-relaxed text-muted">
          Information only, not financial advice. {site.name} doesn&apos;t buy, sell or hold currencies, crypto or gold for you, and no trade is made at these prices.
        </p>
      </div>
    </section>
  );
}
