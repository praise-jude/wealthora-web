"use client";

import { useState, useSyncExternalStore } from "react";
import { seasonKey } from "@/lib/season";

/**
 * The festive greeting for customers: shown from 15 December and gone from 15 January (Lagos date), every year (lib/season.ts).
 * It checks the date in the browser, so cached pages still switch on and off on time. A visitor can close it for the rest of their visit.
 */
const subscribe = () => () => {};
const snapshot = (): string => {
  const k = seasonKey();
  if (!k) return "";
  try {
    if (sessionStorage.getItem(k)) return "";
  } catch {}
  return k;
};

export function SeasonGreeting() {
  const key = useSyncExternalStore(subscribe, snapshot, () => "");
  const [closed, setClosed] = useState(false);
  if (!key || closed) return null;
  return (
    <div role="status" data-testid="season-greeting" className="relative bg-linear-to-r from-[#7a0010] via-[#b3001b] to-[#7a0010] px-10 py-2 text-center text-sm font-semibold text-white">
      <span aria-hidden="true">🎄 </span>
      Merry Christmas and a Happy New Year from all of us at Wealthora Bet! Thank you for being with us.
      <span aria-hidden="true"> 🎁</span>
      <button
        type="button"
        aria-label="Close greeting"
        onClick={() => {
          setClosed(true);
          try {
            sessionStorage.setItem(key, "1");
          } catch {}
        }}
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full px-2 text-lg leading-none text-white/80 hover:text-white"
      >
        ×
      </button>
    </div>
  );
}
