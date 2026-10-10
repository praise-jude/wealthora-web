"use client";

import { useEffect, useRef, useState } from "react";

const FILTERS: [string, string][] = [
  ["all", "All"],
  ["live", "Live"],
  ["waiting", "Waiting for result"],
  ["upcoming", "Upcoming"],
  ["video", "With video"],
  ["settled", "Settled"],
  ["void", "Cancelled"],
];

/**
 * Instant search over the fixtures list (Admin → Sportsbook): type a team, league, sport or date, and/or pick a filter.
 * Each fixture row carries data-fx (its searchable text) and data-state; rows that don't match are hidden.
 */
export function SportsbookSearch({ counts, total }: { counts: Record<string, number>; total: number }) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(total);
  const input = useRef<HTMLInputElement>(null);

  const apply = (nextQ: string, nextFilter: string) => {
    setQ(nextQ);
    setFilter(nextFilter);
    const words = nextQ.toLowerCase().split(/\s+/).filter(Boolean);
    let n = 0;
    document.querySelectorAll<HTMLElement>("[data-fx]").forEach((el) => {
      const states = (el.dataset.state ?? "").split(" ");
      const ok = words.every((w) => (el.dataset.fx ?? "").includes(w)) && (nextFilter === "all" || states.includes(nextFilter));
      el.style.display = ok ? "" : "none";
      if (ok) n++;
    });
    setShown(n);
  };

  // "Find a match" at the top of the page jumps here (#fixtures) and puts the cursor in the box.
  useEffect(() => {
    const focus = () => window.location.hash === "#fixtures" && input.current?.focus({ preventScroll: true });
    focus();
    window.addEventListener("hashchange", focus);
    return () => window.removeEventListener("hashchange", focus);
  }, []);

  return (
    <div className="sticky top-0 z-10 -mx-5 -mt-5 flex flex-col gap-2 rounded-t-lg border-b border-line bg-card px-5 pb-3 pt-5">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => apply(e.target.value, filter)}
          placeholder="Search team, league, sport or date (e.g. chelsea, premier, 12 oct)"
          aria-label="Search fixtures"
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none"
        />
        <span className="text-xs text-muted" aria-live="polite">
          {shown === total ? `${total} fixtures` : `${shown} of ${total} shown`}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter fixtures">
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => apply(q, key)}
            className={`h-8 rounded-full border px-3 text-xs font-bold ${filter === key ? "border-orange bg-orange text-white" : "border-line bg-card text-ink hover:border-orange"}`}
          >
            {label}
            {key !== "all" && counts[key] ? ` · ${counts[key]}` : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
