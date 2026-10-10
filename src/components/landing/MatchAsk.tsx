"use client";

import { useState, useTransition } from "react";
import { FaRobot } from "react-icons/fa6";
import { askMatchAction } from "@/app/actions/matchai";

/** "Ask the AI about this match" box on a public match page. */
export function MatchAsk({ fixtureId, home, away }: { fixtureId: string; home: string; away: string }) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const suggestions = [`Who will win, ${home} or ${away}?`, "Will there be many goals?", "Will both teams score?", "What's the most likely score?"];

  const ask = (text: string) =>
    run(async () => {
      setError(null);
      setAnswer(null);
      const r = await askMatchAction(fixtureId, text);
      if (r.ok) setAnswer(r.answer);
      else setError(r.error);
    });

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-6">
      <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold">
        <FaRobot aria-hidden className="text-orange" /> Ask the AI about this match
      </h2>
      <div className="flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <button key={s} type="button" disabled={pending} onClick={() => (setQ(s), ask(s))} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold hover:border-orange disabled:opacity-60">
            {s}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 3) ask(q);
        }}
        className="flex gap-2"
      >
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={200} placeholder="Ask anything about this match…" aria-label="Your question" className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        <button type="submit" disabled={pending || q.trim().length < 3} className="h-11 shrink-0 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Thinking…" : "Ask"}
        </button>
      </form>
      {answer && <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm leading-relaxed text-body">{answer}</p>}
      {error && <p className="m-0 rounded-lg bg-danger-tint px-4 py-3 text-sm text-danger">{error}</p>}
      <p className="m-0 text-xs text-muted">Answers use this match&apos;s numbers only and are predictions, never guarantees. 18+.</p>
    </div>
  );
}
