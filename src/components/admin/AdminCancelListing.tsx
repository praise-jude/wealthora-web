"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { adminCancelListing, type MarketState } from "@/app/actions/market";
import { useFormAction } from "@/lib/useFormAction";

/** Take a member's listing down, with a reason that goes to the audit log and the seller. */
export function AdminCancelListing({ id }: { id: string }) {
  const [state, onSubmit, pending] = useFormAction<MarketState>(adminCancelListing.bind(null, id));
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input name="reason" required minLength={5} maxLength={300} placeholder="Reason (audit log)" aria-label="Reason" className="h-8 w-48 rounded-md border border-line bg-field px-2.5 text-xs text-ink focus:border-orange focus:outline-none" autoComplete="off" />
      <button type="submit" disabled={pending} className="h-8 rounded-md border border-line px-3 text-xs font-semibold hover:border-danger hover:text-danger disabled:opacity-60">
        {pending ? "Removing…" : "Take down"}
      </button>
      {state?.error && (
        <span role="alert" className="basis-full text-xs text-danger">
          {state.error}
        </span>
      )}
    </form>
  );
}
