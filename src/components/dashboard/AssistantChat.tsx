"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { FaPaperPlane, FaRobot } from "react-icons/fa6";
import { askAction } from "@/app/actions/together";

type Msg = { role: "me" | "ai"; text: string; code?: string | null; picks?: string[] };

const STARTERS = ["What does odds of 2.50 mean?", "Give me 3 home wins this weekend", "Explain Flexi Cut", "Wetin be accumulator?", "How do group tickets work?"];

/** Chat with the betting assistant. Suggested picks come back as a booking code the member can load into their slip. */
export function AssistantChat({ history, left: startLeft }: { history: { q: string; a: string }[]; left: number }) {
  const [msgs, setMsgs] = useState<Msg[]>(history.flatMap((h) => [{ role: "me" as const, text: h.q }, { role: "ai" as const, text: h.a }]));
  const [text, setText] = useState("");
  const [left, setLeft] = useState(startLeft);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length, pending]);

  function ask(q: string) {
    const question = q.trim();
    if (!question || pending) return;
    setError(null);
    setText("");
    setMsgs((m) => [...m, { role: "me", text: question }]);
    run(async () => {
      const r = await askAction(question);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setMsgs((m) => [...m, { role: "ai", text: r.reply, code: r.code, picks: r.picks }]);
      setLeft(r.left);
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <div className="flex max-h-[60vh] min-h-64 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite">
        {msgs.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted">
            <FaRobot className="text-3xl text-orange" aria-hidden />
            Ask me about odds, markets or this weekend&apos;s matches, in English, Pidgin, Yorùbá, Hausa or Igbo.
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "me" ? "self-end" : "self-start"}>
            <div className={`max-w-[85vw] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-xl ${m.role === "me" ? "bg-orange text-white" : "bg-field text-ink"}`}>{m.text}</div>
            {m.picks && m.picks.length > 0 && (
              <div className="mt-1.5 flex max-w-xl flex-col gap-1 rounded-xl border border-line p-3 text-xs">
                {m.picks.map((p, j) => (
                  <span key={j}>• {p}</span>
                ))}
                {m.code && (
                  <a href={`/dashboard/sports?code=${m.code}`} className="mt-1 inline-flex h-9 w-fit items-center rounded-full bg-orange px-4 font-bold text-white no-underline hover:bg-blue">
                    Load into my slip
                  </a>
                )}
              </div>
            )}
          </div>
        ))}
        {pending && <div className="self-start rounded-2xl bg-field px-4 py-2.5 text-sm text-muted">Thinking…</div>}
        <div ref={end} />
      </div>
      {msgs.length === 0 && (
        <div className="flex flex-wrap gap-1.5">
          {STARTERS.map((s) => (
            <button key={s} type="button" onClick={() => ask(s)} className="rounded-full border border-line px-3 py-1.5 text-xs hover:border-orange">
              {s}
            </button>
          ))}
        </div>
      )}
      {error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{error}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Ask anything about betting here…" aria-label="Your question" className="h-11 min-w-0 flex-1 rounded-full border border-line bg-field px-4 text-sm text-ink focus:border-orange focus:outline-none" />
        <button type="submit" disabled={pending || !text.trim() || left <= 0} aria-label="Send" className="grid size-11 flex-none place-items-center rounded-full bg-orange text-white hover:bg-blue disabled:opacity-60">
          <FaPaperPlane aria-hidden />
        </button>
      </form>
      <span className="text-[11px] text-muted">
        {left} question{left === 1 ? "" : "s"} left today. Suggestions are opinions, not guarantees: any bet can lose. 18+ only.
      </span>
    </div>
  );
}
