"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { reviewFlag, runFraudChecks, type FraudState } from "@/app/actions/fraud";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-9 min-w-0 flex-1 basis-56 rounded-md border border-line bg-field px-2.5 text-xs text-ink focus:border-orange focus:outline-none";

/** Review one open alert: a note is required, then confirm or dismiss. */
export function FlagReview({ id }: { id: string }) {
  const outcome = useRef<"confirmed" | "dismissed">("dismissed");
  const [state, onSubmit, pending] = useFormAction<FraudState>((prev, form) => reviewFlag(id, outcome.current, prev, form));
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input name="note" required minLength={5} maxLength={400} placeholder="What did you find? (audit log)" aria-label="Note" className={input} autoComplete="off" />
      <button type="submit" disabled={pending} onClick={() => (outcome.current = "dismissed")} className="h-9 rounded-md border border-line px-3 text-xs font-semibold hover:border-orange hover:text-orange disabled:opacity-60">
        Dismiss
      </button>
      <button type="submit" disabled={pending} onClick={() => (outcome.current = "confirmed")} className="h-9 rounded-md bg-danger px-3 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60">
        Confirm fraud
      </button>
      {state?.error && (
        <span role="alert" className="basis-full text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}

export function RunChecksButton() {
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={busy}
        className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
        onClick={async () => {
          setBusy(true);
          const r = await runFraudChecks();
          setBusy(false);
          setMsg(r?.error ?? r?.success ?? "");
          router.refresh();
        }}
      >
        {busy ? "Checking…" : "Run checks now"}
      </button>
      {msg && (
        <span role="status" className="text-sm text-body">
          {msg}
        </span>
      )}
    </div>
  );
}
