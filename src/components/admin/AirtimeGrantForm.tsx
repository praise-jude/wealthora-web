"use client";

import { grantAirtimeAction, type GrantState } from "@/app/actions/airtime";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

/** Give a member airtime (contest winners, sponsor prizes). Paid from the VTpass wallet when they claim it. */
export function AirtimeGrantForm() {
  const [state, onSubmit, pending] = useFormAction<GrantState>(grantAirtimeAction);
  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Member email
        <input name="email" type="email" required className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Amount (₦)
        <input name="amount" inputMode="decimal" required placeholder="500" className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Reason (they see it)
        <input name="reason" maxLength={120} placeholder="Weekly prediction winner" className={input} />
      </label>
      <button type="submit" disabled={pending} className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60">
        {pending ? "Giving…" : "Give airtime"}
      </button>
      {state?.error && <p className="m-0 text-sm text-danger sm:col-span-4">{state.error}</p>}
      {state?.success && <p className="m-0 text-sm text-success sm:col-span-4">{state.success}</p>}
    </form>
  );
}
