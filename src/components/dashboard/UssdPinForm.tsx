"use client";

import { setUssdPinAction, type UssdState } from "@/app/actions/ussd";
import { useFormAction } from "@/lib/useFormAction";
import { PasswordInput } from "@/components/ui/PasswordInput";

const input = "h-11 w-32 rounded-lg border border-line bg-field px-3 text-center font-mono text-lg tracking-[0.4em] text-ink focus:border-orange focus:outline-none";

/** Set the 4-digit PIN used to confirm bets and see balances by USSD. */
export function UssdPinForm({ hasPin }: { hasPin: boolean }) {
  const [state, onSubmit, pending] = useFormAction<UssdState>(setUssdPinAction);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {state?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {hasPin ? "New PIN" : "PIN"}
          <PasswordInput name="pin" inputMode="numeric" maxLength={4} pattern="\d{4}" required autoComplete="off" className={input} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Again
          <PasswordInput name="pin2" inputMode="numeric" maxLength={4} pattern="\d{4}" required autoComplete="off" className={input} />
        </label>
        <button type="submit" disabled={pending} className="h-11 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Saving…" : hasPin ? "Change PIN" : "Set PIN"}
        </button>
      </div>
    </form>
  );
}
