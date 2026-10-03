import "server-only";

export type Rates = { BTC: number; ETH: number; USDT: number; updatedAt: string };

let last: Rates | null = null;
let fetchedAt = 0;
let inflight: Promise<Rates | null> | null = null;

async function load(): Promise<Rates | null> {
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether&vs_currencies=ngn", {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) throw new Error(`rates ${res.status}`);
    const j = (await res.json()) as Record<string, { ngn?: number }>;
    const btc = j.bitcoin?.ngn, eth = j.ethereum?.ngn, usdt = j.tether?.ngn;
    if (![btc, eth, usdt].every((n) => typeof n === "number" && n > 0)) throw new Error("bad rates payload");
    last = { BTC: btc!, ETH: eth!, USDT: usdt!, updatedAt: new Date().toISOString() };
    fetchedAt = Date.now();
    return last;
  } catch (e) {
    console.error("[rates] could not refresh", e instanceof Error ? e.message : e);
    return last; // keep serving the last good rates (clearly time-stamped) rather than nothing
  }
}

/** Indicative market rates in naira, cached for 60 seconds. Used only for estimates; the credited amount is set by the reviewing admin. */
export async function getRates(): Promise<Rates | null> {
  if (last && Date.now() - fetchedAt < 60_000) return last;
  inflight ??= load().finally(() => {
    inflight = null;
  });
  const r = await inflight;
  // Don't show rates older than 6 hours as if they were current.
  return r && Date.now() - new Date(r.updatedAt).getTime() < 6 * 3_600_000 ? r : null;
}
