"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelFreeBet, giveFreeBet, type PromoState } from "@/app/actions/promos";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

/** Give a member a free bet. The server checks everything again and writes the audit log. */
export function GiveFreeBetForm({ defaultOdds, defaultDays }: { defaultOdds: string; defaultDays: number }) {
  const [state, onSubmit, pending] = useFormAction<PromoState>(giveFreeBet);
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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
        <label className={label}>
          Member&apos;s email
          <input name="email" type="email" required className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Amount (₦)
          <input name="amount" inputMode="numeric" required className={input} placeholder="500" autoComplete="off" />
        </label>
        <label className={label}>
          Minimum total odds
          <input name="minOdds" inputMode="decimal" required defaultValue={defaultOdds} className={input} autoComplete="off" />
        </label>
        <label className={label}>
          Lasts (days)
          <input name="days" inputMode="numeric" required defaultValue={defaultDays} className={input} autoComplete="off" />
        </label>
      </div>
      <label className={label}>
        Reason (audit log)
        <input name="reason" required minLength={5} maxLength={200} className={input} placeholder="e.g. Goodwill after a delayed withdrawal" autoComplete="off" />
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Giving…" : "Give free bet"}
      </button>
    </form>
  );
}

export function CancelFreeBetButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex items-center gap-2">
      {error && <span className="text-xs text-danger">{error}</span>}
      <button
        type="button"
        disabled={busy}
        className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger disabled:opacity-60"
        onClick={async () => {
          if (!window.confirm("Cancel this unused free bet?")) return;
          setBusy(true);
          const r = await cancelFreeBet(id);
          setBusy(false);
          if (r?.error) setError(r.error);
          else router.refresh();
        }}
      >
        Cancel
      </button>
    </span>
  );
}
