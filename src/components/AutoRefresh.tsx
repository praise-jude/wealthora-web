"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Refreshes the page's data every `every` ms while the tab is visible (live match pages). */
export function AutoRefresh({ every = 30_000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, every);
    return () => clearInterval(t);
  }, [every, router]);
  return null;
}
