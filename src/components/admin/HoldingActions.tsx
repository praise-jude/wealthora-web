"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setInvestmentValue, settleInvestment, type InvestmentAdminState } from "@/app/actions/investments";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-9 min-w-0 rounded-md border border-line bg-field px-2.5 text-xs text-ink focus:border-orange focus:outline-none";
const btn = "h-9 rounded-md bg-orange px-3 text-xs font-bold text-white hover:bg-blue disabled:opacity-60";

function Mini({ mode, id, current }: { mode: "value" | "payout"; id: string; current: number }) {
  const action = mode === "value" ? setInvestmentValue.bind(null, id) : settleInvestment.bind(null, id);
  const [state, onSubmit, pending] = useFormAction<InvestmentAdminState>(action);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input name={mode} inputMode="decimal" required defaultValue={String(current)} aria-label={mode === "value" ? "New value in naira" : "Payout in naira"} className={`${input} w-32`} />
      <input name="reason" required minLength={5} maxLength={300} placeholder="Reason (audit log)" aria-label="Reason" className={`${input} w-52 max-sm:w-full`} autoComplete="off" />
      <button type="submit" disabled={pending} className={btn}>
        {pending ? "Saving…" : mode === "value" ? "Update value" : "Pay out & close"}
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

/** Revalue or settle one active holding. */
export function HoldingActions({ id, value }: { id: string; value: number }) {
  const [open, setOpen] = useState<"" | "value" | "payout">("");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button type="button" className="h-8 rounded-md border border-line px-3 text-xs font-semibold hover:border-orange hover:text-orange" onClick={() => setOpen(open === "value" ? "" : "value")}>
          Revalue
        </button>
        <button type="button" className="h-8 rounded-md border border-line px-3 text-xs font-semibold hover:border-orange hover:text-orange" onClick={() => setOpen(open === "payout" ? "" : "payout")}>
          Settle
        </button>
      </div>
      {open && <Mini key={open} mode={open} id={id} current={value} />}
    </div>
  );
}
