"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { updatePhone, type PhoneState } from "@/app/actions/profile";
import { useFormAction } from "@/lib/useFormAction";

/** Add or change the phone number on the member's profile. */
export function PhoneForm({ current }: { current: string }) {
  const [state, onSubmit, pending] = useFormAction<PhoneState>(updatePhone);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 border-t border-line pt-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {current ? "Change phone number" : "Add your phone number"}
        <input name="phone" type="tel" required autoComplete="tel" inputMode="tel" defaultValue={current} className="h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" placeholder="0801 234 5678" maxLength={20} />
        <span className="text-xs font-normal text-muted">Nigerian numbers work as written. Outside Nigeria, start with + and your country code.</span>
      </label>
      {state?.error && (
        <p role="alert" className="m-0 text-xs text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 text-xs text-success">
          {state.success}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-9 w-fit rounded-lg bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Save phone number"}
      </button>
    </form>
  );
}
