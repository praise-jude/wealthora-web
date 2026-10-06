"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FaCommentDots, FaPaperPlane, FaXmark } from "react-icons/fa6";
import { chatFetch, chatSend, type ChatMessage } from "@/app/actions/support";
import { cn } from "@/components/ui/cn";

/**
 * Chat bubble on every dashboard page. Messages go to the support team's inbox (Admin → Support) and replies show here
 * within a few seconds while the panel is open. It doesn't pretend anyone is online: replies come when the team is available.
 */
export function SupportChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  // While the panel is open (and the tab is in view) look for new replies every 5 seconds.
  useEffect(() => {
    if (!open) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      if (stopped) return;
      if (document.visibilityState === "visible") {
        try {
          const v = await chatFetch();
          if (!stopped) {
            setMessages(v.messages);
            setLoaded(true);
          }
        } catch {
          // offline or a blip: try again next time
        }
      }
      timer = setTimeout(tick, 5_000);
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const v = await chatSend(body);
      setMessages(v.messages);
      setLoaded(true);
      if (v.error) setError(v.error);
      else setText("");
    } catch {
      setError("Couldn't send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Chat with support"
          className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-full bg-orange text-2xl text-white shadow-card hover:bg-blue lg:bottom-6 lg:right-6"
        >
          <FaCommentDots aria-hidden />
        </button>
      )}
      {open && (
        <section
          role="dialog"
          aria-label="Chat with support"
          className="fixed inset-x-0 bottom-0 z-50 flex h-[min(560px,85dvh)] flex-col overflow-hidden rounded-t-xl border border-line bg-card shadow-card sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[380px] sm:rounded-xl"
        >
          <header className="flex items-center justify-between gap-3 bg-black px-4 py-3 text-white">
            <div className="flex flex-col">
              <span className="text-sm font-bold">Chat with support</span>
              <span className="text-xs text-gray-400">We reply here as soon as someone is available.</span>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="grid size-9 place-items-center text-lg text-gray-300 hover:text-white">
              <FaXmark aria-hidden />
            </button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto bg-page p-4" aria-live="polite">
            {!loaded ? (
              <p className="m-auto text-sm text-muted">Loading…</p>
            ) : messages.length === 0 ? (
              <p className="m-auto max-w-[260px] text-center text-sm leading-relaxed text-muted">
                Tell us what you need. Include any reference (for example a BET-, DEP- or WDR- code). Never share your password or a login code.
              </p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={cn("flex max-w-[85%] flex-col gap-0.5 rounded-lg px-3 py-2 text-sm", m.mine ? "self-end bg-orange text-white" : "self-start border border-line bg-card text-ink")}>
                  <p className="m-0 whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                  <span className={cn("text-[10px]", m.mine ? "text-white/75" : "text-muted")}>
                    {m.mine ? "You" : "Support"} · {m.time}
                  </span>
                </div>
              ))
            )}
            <div ref={end} />
          </div>

          {error && (
            <p role="alert" className="m-0 border-t border-line bg-danger-tint px-4 py-2 text-xs text-danger">
              {error}
            </p>
          )}
          <form
            className="flex items-end gap-2 border-t border-line p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={2}
              maxLength={2000}
              placeholder="Type your message"
              aria-label="Message"
              className="min-h-11 flex-1 resize-none rounded-lg border border-line bg-field px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none"
            />
            <button type="submit" disabled={sending || !text.trim()} aria-label="Send" className="grid size-11 flex-none place-items-center rounded-lg bg-orange text-white hover:bg-blue disabled:opacity-50">
              <FaPaperPlane aria-hidden />
            </button>
          </form>
          <p className="m-0 border-t border-line px-4 py-2 text-[11px] text-muted">
            Quick answers in the{" "}
            <Link href="/help" className="font-semibold">
              Help centre
            </Link>
            . Your chats are also kept under{" "}
            <Link href="/dashboard/support" className="font-semibold" onClick={() => setOpen(false)}>
              Support
            </Link>
            .
          </p>
        </section>
      )}
    </>
  );
}
