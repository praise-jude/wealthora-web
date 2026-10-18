"use client";

import { useState } from "react";
import { FaCopy } from "react-icons/fa6";

/** The day's tips as arranged text, with one button that copies it all (to paste into a bet slip or notes). */
export function CopyTipsText({ text, title = "Today's tips as text" }: { text: string; title?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } catch {
      setDone(false);
    }
  };
  return (
    <details className="rounded-xl border border-line bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-bold">
        <span>📋 {title}</span>
        <span className="text-xs font-semibold text-orange">Show</span>
      </summary>
      <div className="flex flex-col gap-2 border-t border-line p-4">
        <button type="button" onClick={copy} className="inline-flex h-10 w-fit items-center gap-2 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue">
          <FaCopy aria-hidden /> {done ? "Copied ✓" : "Copy all"}
        </button>
        <pre className="m-0 max-h-[420px] overflow-auto whitespace-pre-wrap rounded-lg bg-field p-3 font-mono text-xs leading-relaxed text-ink">{text}</pre>
      </div>
    </details>
  );
}
