import "server-only";

type Table = { rates: Record<string, number>; at: number };
let cache: Table | null = null;
let inflight: Promise<Table | null> | null = null;

async function load(): Promise<Table | null> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store", signal: AbortSignal.timeout(6_000) });
    if (!res.ok) throw new Error(`fx ${res.status}`);
    const j = (await res.json()) as { result?: string; rates?: Record<string, number> };
    if (j.result !== "success" || !j.rates?.NGN) throw new Error("bad fx payload");
    cache = { rates: j.rates, at: Date.now() };
    return cache;
  } catch (e) {
    console.error("[fx] could not refresh", e instanceof Error ? e.message : e);
    return cache; // keep using the last good table
  }
}

/** Market exchange rates (USD base), cached for an hour. Used only to show approximate local amounts, never to charge anyone. */
export async function getFxTable(): Promise<Table | null> {
  if (cache && Date.now() - cache.at < 3_600_000) return cache;
  inflight ??= load().finally(() => {
    inflight = null;
  });
  const t = await inflight;
  return t && Date.now() - t.at < 48 * 3_600_000 ? t : null;
}

/** Convert between any two currencies. Returns null when a rate isn't available (we show nothing rather than guess). */
export async function convertAmount(amount: number, from: string, to: string): Promise<number | null> {
  if (from === to) return amount;
  const t = await getFxTable();
  const a = t?.rates[from];
  const b = t?.rates[to];
  if (!a || !b) return null;
  return (amount / a) * b;
}
