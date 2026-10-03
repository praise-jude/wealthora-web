"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { setCryptoTwoApprovers, type SettingsState } from "@/app/actions/settings";
import { useFormAction } from "@/lib/useFormAction";

/** Super-admin switch: second approver for large crypto credits ON or OFF. */
export function ApproverSwitch({ on }: { on: boolean }) {
  const [state, onSubmit, pending] = useFormAction<SettingsState>(setCryptoTwoApprovers.bind(null, !on));
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-card px-4 py-3">
      <div className="flex min-w-0 flex-1 basis-64 flex-col">
        <span className="text-sm font-bold">Second approver: {on ? "ON" : "OFF"}</span>
        <span className="text-xs text-muted">{on ? "Large crypto credits need two different admins." : "One admin can verify and credit any crypto deposit."}</span>
      </div>
      <input name="reason" required minLength={5} maxLength={300} placeholder="Reason (audit log)" aria-label="Reason" className="h-9 w-56 rounded-md border border-line bg-field px-2.5 text-xs text-ink focus:border-orange focus:outline-none max-sm:w-full" autoComplete="off" />
      <button type="submit" disabled={pending} className="h-9 rounded-md bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : on ? "Turn OFF second approver" : "Turn ON second approver"}
      </button>
      {state?.error && (
        <span role="alert" className="basis-full text-xs text-danger">
          {state.error}
        </span>
      )}
      {state?.success && (
        <span role="status" className="basis-full text-xs text-success">
          {state.success}
        </span>
      )}
    </form>
  );
}
