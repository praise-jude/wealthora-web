"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { payAgentAction, setAgent, type AgentState } from "@/app/actions/agents";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

/** Add an agent, change a rate, or remove agent status. */
export function AgentForm({ defaultRate }: { defaultRate: number }) {
  const [state, onSubmit, pending] = useFormAction<AgentState>(setAgent);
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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className={label}>
          Member&apos;s email
          <input name="email" type="email" required className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Commission (% of net revenue)
          <input name="rate" inputMode="decimal" defaultValue={defaultRate} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Commission on counter stakes (%)
          <input name="salesRate" inputMode="decimal" defaultValue={0} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Reason (audit log)
          <input name="reason" required minLength={5} maxLength={300} className={input} placeholder="e.g. Signed agent agreement" autoComplete="off" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" name="remove" className="size-4 accent-orange" /> Remove agent status instead
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Save agent"}
      </button>
    </form>
  );
}

export function PayAgentButton({ agentId, period, amount, month }: { agentId: string; period: string; amount: string; month: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<AgentState>(undefined);
  if (note?.success) return <span className="text-xs font-semibold text-success">{note.success}</span>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {note?.error && <span className="text-xs text-danger">{note.error}</span>}
      <button
        type="button"
        disabled={busy}
        className="h-8 rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60"
        onClick={async () => {
          if (!window.confirm(`Pay ${amount} commission for ${month} into this agent's Funding wallet? This can't be undone.`)) return;
          setBusy(true);
          const r = await payAgentAction(agentId, period);
          setBusy(false);
          setNote(r);
          if (r?.success) router.refresh();
        }}
      >
        {busy ? "Paying…" : `Pay ${amount}`}
      </button>
    </span>
  );
}
