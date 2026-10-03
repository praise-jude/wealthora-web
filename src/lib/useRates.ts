"use client";

import { useEffect, useState } from "react";

export type LiveRates = { BTC: number; ETH: number; USDT: number; updatedAt: string };

/** Indicative crypto→naira rates, refreshed every minute while the page is open. null = not available (never guess). */
export function useRates(): { rates: LiveRates | null; loading: boolean } {
  const [state, setState] = useState<{ rates: LiveRates | null; loading: boolean }>({ rates: null, loading: true });
  useEffect(() => {
    let stopped = false;
    async function load() {
      try {
        const r = await fetch("/api/rates", { cache: "no-store" });
        const j = (await r.json()) as { rates: LiveRates | null };
        if (!stopped) setState({ rates: j.rates ?? null, loading: false });
      } catch {
        if (!stopped) setState((s) => ({ ...s, loading: false }));
      }
    }
    load();
    const t = setInterval(load, 60_000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, []);
  return state;
}

export const coinOf = (assetIdOrLabel: string): "BTC" | "ETH" | "USDT" => (assetIdOrLabel.startsWith("ETH") ? "ETH" : assetIdOrLabel.startsWith("USDT") ? "USDT" : "BTC");
