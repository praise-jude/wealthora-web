"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FaPaperPlane, FaTicket } from "react-icons/fa6";
import { chatModerateAction, chatPollAction, chatPostAction } from "@/app/actions/together";
import type { ChatMsg } from "@/server/matchchat";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });

/** Watch-party chat for one match. Polls every 5 seconds while the tab is visible. Admins can remove messages and mute members. */
export function MatchChat({ fixtureId, initial, isAdmin, live }: { fixtureId: string; initial: ChatMsg[]; isAdmin: boolean; live: boolean }) {
  const [msgs, setMsgs] = useState(initial);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const m = await chatPollAction(fixtureId).catch(() => null);
    if (m) setMsgs(m);
  }, [fixtureId]);
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, live ? 5_000 : 15_000);
    return () => clearInterval(t);
  }, [refresh, live]);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [msgs.length]);

  async function send(value: string) {
    setBusy(true);
    setError(null);
    const r = await chatPostAction(fixtureId, value);
    setBusy(false);
    if (r.error) setError(r.error);
    else {
      if (r.messages) setMsgs(r.messages);
      setText("");
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="flex h-72 flex-col gap-1.5 overflow-y-auto rounded-lg bg-field p-3" aria-live="polite">
        {msgs.length === 0 ? (
          <p className="m-auto text-center text-sm text-muted">No messages yet. Say hello and share your ticket!</p>
        ) : (
          msgs.map((m) => (
            <div key={m.id} className="group flex items-start gap-2 text-sm">
              <span className="min-w-0 break-words">
                <strong className={m.mine ? "text-orange" : "text-ink"}>{m.name}</strong> <span className="text-[11px] text-muted">{time(m.at)}</span>
                <br />
                {m.text}
              </span>
              {isAdmin && (
                <span className="ml-auto flex flex-none gap-1 opacity-60 group-hover:opacity-100">
                  <button type="button" className="text-[11px] text-danger" onClick={async () => (await chatModerateAction(m.id, false)).ok && refresh()}>
                    Remove
                  </button>
                  <button type="button" className="text-[11px] text-danger" onClick={async () => (await chatModerateAction(m.id, true)).ok && refresh()}>
                    Mute
                  </button>
                </span>
              )}
            </div>
          ))
        )}
      </div>
      {error && <p className="m-0 text-xs text-danger">{error}</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send(text);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Say something…" aria-label="Chat message" className="h-10 min-w-0 flex-1 rounded-full border border-line bg-card px-4 text-sm text-ink focus:border-orange focus:outline-none" />
        <button type="button" disabled={busy} onClick={() => send("\u0000share")} title="Share my bet on this match" aria-label="Share my bet on this match" className="grid size-10 flex-none place-items-center rounded-full border border-line text-orange hover:border-orange disabled:opacity-60">
          <FaTicket aria-hidden />
        </button>
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send" className="grid size-10 flex-none place-items-center rounded-full bg-orange text-white hover:bg-blue disabled:opacity-60">
          <FaPaperPlane aria-hidden />
        </button>
      </form>
      <span className="text-[11px] text-muted">Be kind. Links and phone numbers are hidden. Never share your password or PIN.</span>
    </div>
  );
}
