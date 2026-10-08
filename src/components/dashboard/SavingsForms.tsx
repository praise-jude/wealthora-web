"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { releaseSavingsAction, savePlanAction, winTargetAction, type SimpleState } from "@/app/actions/together";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const button = "h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60";

function Feedback({ s }: { s: SimpleState }) {
  if (s?.error) return <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{s.error}</p>;
  if (s?.success) return <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{s.success}</p>;
  return null;
}
function useRefreshOn(s: SimpleState) {
  const router = useRouter();
  useEffect(() => {
    if (s?.success) router.refresh();
  }, [s, router]);
}

/** Win & Save: the share of each win to put aside and the unlock date. */
export function SavePlanForm({ pct, until, minDate }: { pct: number; until: string; minDate: string }) {
  const [s, onSubmit, pending] = useFormAction<SimpleState>(savePlanAction);
  useRefreshOn(s);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Save this share of every win
          <select name="pct" defaultValue={String(pct)} className={input}>
            {[0, 5, 10, 15, 20, 25, 30, 40, 50].map((p) => (
              <option key={p} value={p}>
                {p === 0 ? "Off" : `${p}%`}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Keep it locked until
          <input type="date" name="until" defaultValue={until} min={minDate} className={input} />
        </label>
      </div>
      <Feedback s={s} />
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

/** Move unlocked savings back to the wallet. */
export function ReleaseForm({ max }: { max: number }) {
  const [s, onSubmit, pending] = useFormAction<SimpleState>(releaseSavingsAction);
  useRefreshOn(s);
  return (
    <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
      <label className={`${label} w-40`}>
        Amount (₦)
        <input name="amount" defaultValue={String(max / 100)} inputMode="decimal" className={input} />
      </label>
      <button type="submit" disabled={pending} className={button}>
        {pending ? "Moving…" : "Move to my wallet"}
      </button>
      <div className="w-full">
        <Feedback s={s} />
      </div>
    </form>
  );
}

/** Win target: auto-request a withdrawal when the wallet reaches the target. */
export function WinTargetForm({ target, amount, label: current }: { target: number | null; amount: number | null; label: string | null }) {
  const [s, onSubmit, pending] = useFormAction<SimpleState>(winTargetAction);
  useRefreshOn(s);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {current && target && amount && (
        <p className="m-0 rounded-md bg-field px-3 py-2 text-sm">
          On: when your wallet reaches <strong>₦{(target / 100).toLocaleString("en-US")}</strong>, we request a <strong>₦{(amount / 100).toLocaleString("en-US")}</strong> withdrawal to {current}.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          When my wallet reaches (₦)
          <input name="target" required inputMode="decimal" defaultValue={target ? String(target / 100) : ""} placeholder="50000" className={input} />
        </label>
        <label className={label}>
          Withdraw this much (₦)
          <input name="amount" required inputMode="decimal" defaultValue={amount ? String(amount / 100) : ""} placeholder="40000" className={input} />
        </label>
        <label className={label}>
          Bank name
          <input name="bankName" required placeholder="e.g. GTBank" className={input} />
        </label>
        <label className={label}>
          Account number
          <input name="account" required inputMode="numeric" maxLength={10} placeholder="10 digits" className={input} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Account name (as your bank shows it)
          <input name="accountName" required className={input} />
        </label>
      </div>
      <Feedback s={s} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Saving…" : current ? "Update win target" : "Set win target"}
        </button>
      </div>
    </form>
  );
}

/** Turn the win target off. */
export function ClearTargetButton() {
  const [s, onSubmit, pending] = useFormAction<SimpleState>(winTargetAction);
  useRefreshOn(s);
  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="clear" value="1" />
      <button type="submit" disabled={pending} className="h-9 rounded-md border border-line px-3 text-xs font-semibold text-danger">
        Turn off win target
      </button>
    </form>
  );
}
