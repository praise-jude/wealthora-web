"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Keeps the page current without a manual reload. Every few seconds (only while the tab is visible) it asks the server for a
 * small fingerprint; when that changes, the page's data is refreshed in place. Typed form input is not lost.
 */
export function LivePulse({ every = 10000 }: { every?: number }) {
  const router = useRouter();
  const seen = useRef<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/pulse", { cache: "no-store" });
          if (res.ok) {
            const { v } = (await res.json()) as { v: string };
            if (seen.current !== null && v !== seen.current) router.refresh();
            seen.current = v;
          }
        } catch {
          // offline or a blip: try again next time
        }
      }
      timer = setTimeout(tick, every);
    }
    tick();
    const onVisible = () => document.visibilityState === "visible" && (clearTimeout(timer), tick());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [every, router]);

  return null;
}
