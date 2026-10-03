"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { adminReply, createTicket, memberReply, setTicketStatus, type SupportState } from "@/app/actions/support";
import { SUPPORT_CATEGORIES } from "@/lib/support";
import { useFormAction } from "@/lib/useFormAction";

const input = "w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const submit = "h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60";

function Notice({ state }: { state: SupportState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

/** Member: start a new request. On success the server sends them to the new conversation. */
export function NewTicketForm() {
  const [state, onSubmit, pending] = useFormAction<SupportState>(createTicket);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Notice state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Title
          <input name="subject" required minLength={4} maxLength={150} className={`${input} h-10`} placeholder="e.g. My deposit hasn't shown up" autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          About
          <select name="category" className={`${input} h-10`} defaultValue="Deposits">
            {SUPPORT_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        What do you need?
        <textarea name="body" required minLength={10} maxLength={4000} rows={5} className={`${input} py-2`} placeholder="Include any reference, for example a DEP- or WDR- code. Never share your password." />
      </label>
      <button type="submit" disabled={pending} className={submit}>
        {pending ? "Sending…" : "Send request"}
      </button>
    </form>
  );
}

/** Reply box for the member (mode "member") or an admin (mode "admin", with a close option). */
export function ReplyForm({ id, mode }: { id: string; mode: "member" | "admin" }) {
  const [state, onSubmit, pending] = useFormAction<SupportState>(mode === "admin" ? adminReply.bind(null, id) : memberReply.bind(null, id));
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      ref.current?.reset();
      router.refresh();
    }
  }, [state, router]);
  return (
    <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3">
      <Notice state={state} />
      <textarea name="body" required maxLength={4000} rows={4} className={`${input} py-2`} placeholder={mode === "admin" ? "Write your reply to the member" : "Add a message"} aria-label="Message" />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={submit}>
          {pending ? "Sending…" : mode === "admin" ? "Send reply" : "Send"}
        </button>
        {mode === "admin" && (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" name="close" className="size-4 accent-orange" /> Close the request after replying
          </label>
        )}
      </div>
    </form>
  );
}

/** Admin: close or reopen. */
export function TicketStatusButton({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const closed = status === "closed";
  return (
    <button
      type="button"
      className="h-9 rounded-md border border-line px-4 text-xs font-semibold hover:border-orange hover:text-orange"
      onClick={async () => {
        await setTicketStatus(id, closed ? "open" : "closed");
        router.refresh();
      }}
    >
      {closed ? "Reopen" : "Close request"}
    </button>
  );
}
