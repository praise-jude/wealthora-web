"use client";

import { useMemo, useState } from "react";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { FaqItem } from "@/components/landing/FaqItem";
import type { HelpTopic } from "@/lib/data/help";

/** The help articles with a search box. Works without the search too: every answer is on the page. */
export function HelpSearch({ topics }: { topics: HelpTopic[] }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const shown = useMemo(
    () =>
      topics
        .map((t) => ({ ...t, items: words.length ? t.items.filter((i) => words.every((w) => `${i.q} ${i.a}`.toLowerCase().includes(w))) : t.items }))
        .filter((t) => t.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [topics, q],
  );

  return (
    <div className="flex flex-col gap-8">
      <label className="flex h-12 items-center gap-3 rounded-xl border border-line bg-card px-4 shadow-card">
        <FaMagnifyingGlass className="flex-none text-muted" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search for an answer, for example “cash out”"
          aria-label="Search the help centre"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-muted focus:outline-none"
        />
      </label>
      {shown.length === 0 ? (
        <p className="m-0 text-body">Nothing matched “{q}”. Try a different word, or contact our team using the details below.</p>
      ) : (
        shown.map((t) => (
          <section key={t.topic} aria-label={t.topic} className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">{t.topic}</h2>
            {t.items.map((i) => (
              <FaqItem key={i.q} question={i.q} answer={i.a} />
            ))}
          </section>
        ))
      )}
    </div>
  );
}
