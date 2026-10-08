"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { flagChatAction } from "@/app/actions/together";
import type { ChatLogRow } from "@/server/assistant";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** One question and answer, with a Flag button (and a note on what was wrong). */
export function AiChatRow({ row }: { row: ChatLogRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(row.note ?? "");
  const [pending, run] = useTransition();
  const save = (flagged: boolean) =>
    run(async () => {
      await flagChatAction(row.id, flagged, note);
      setOpen(false);
      router.refresh();
    });

  return (
    <li className={`flex flex-col gap-2 rounded-lg border p-4 ${row.flagged ? "border-danger/50 bg-danger-tint/40" : "border-line"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          <a href={`/admin/users/${row.userId}`} className="font-semibold">
            {row.name}
          </a>{" "}
          · {row.email} · {when(row.at)}
        </span>
        {row.flagged ? (
          <span className="flex items-center gap-2">
            <span className="rounded-full bg-danger px-2 py-0.5 font-bold text-white">Flagged</span>
            <button type="button" disabled={pending} onClick={() => save(false)} className="font-semibold text-ink underline">
              Unflag
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setOpen((o) => !o)} className="h-7 rounded-md border border-line px-2.5 font-semibold text-ink hover:border-danger hover:text-danger">
            🚩 Flag answer
          </button>
        )}
      </div>
      <p className="m-0 text-sm">
        <strong>Q:</strong> {row.question}
      </p>
      <p className="m-0 whitespace-pre-wrap rounded-md bg-field px-3 py-2 text-sm text-body">
        <strong className="text-ink">A:</strong> {row.answer}
      </p>
      {row.flagged && row.note && <p className="m-0 text-xs text-danger">What was wrong: {row.note}</p>}
      {open && (
        <div className="flex flex-wrap gap-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="What was wrong? (optional)" className="h-9 min-w-0 flex-1 rounded-md border border-line bg-card px-3 text-sm text-ink focus:border-orange focus:outline-none" />
          <button type="button" disabled={pending} onClick={() => save(true)} className="h-9 rounded-md bg-danger px-3 text-xs font-bold text-white disabled:opacity-60">
            {pending ? "Saving…" : "Flag it"}
          </button>
        </div>
      )}
    </li>
  );
}
