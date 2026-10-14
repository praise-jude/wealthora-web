"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustBalanceAction } from "@/app/actions/adjust";

const input = "h-10 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Super admin: add to or take from this member's Funding wallet, with a reason. */
export function AdjustBalance({ userId, balance, onDone }: { userId: string; balance: string; onDone?: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
      <strong className="text-sm">Adjust Funding wallet ({balance})</strong>
      <span className="text-xs text-muted">Use a minus to take money away, e.g. -800000 to remove a test credit. The reason is kept in the audit log and the member&apos;s history.</span>
      <div className="flex flex-wrap gap-2">
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="₦ e.g. -800000" className={`${input} w-40`} aria-label="Amount in naira" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Reason, e.g. remove test credit" className={`${input} min-w-0 flex-1`} aria-label="Reason" />
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            confirm(`${amount.trim().startsWith("-") ? "Take" : "Add"} ₦${amount.replace(/^-/, "")} ${amount.trim().startsWith("-") ? "from" : "to"} this wallet?`) &&
            run(async () => {
              const r = await adjustBalanceAction(userId, amount, reason);
              setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
              if (r.ok) {
                setAmount("");
                setReason("");
                onDone?.();
              }
              router.refresh();
            })
          }
          className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          Apply
        </button>
      </div>
      {msg && <p role="status" className={`m-0 text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
