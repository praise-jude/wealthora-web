"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { requestWithdrawal, type WithdrawRequestState } from "@/app/actions/withdrawals";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";

export function WithdrawForm({ disabledReason }: { disabledReason?: string }) {
  const [state, action, pending] = useActionState<WithdrawRequestState, FormData>(requestWithdrawal, undefined);
  const router = useRouter();
  // Show the success message instantly, then refresh balances in the background.
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  if (disabledReason) return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">{disabledReason}</p>;

  return (
    <form action={action} className="flex flex-col gap-3.5">
      {state?.error && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
          {state.success}
        </p>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Amount (NGN)
        <input name="amount" inputMode="decimal" required className={fieldClass} placeholder="50,000" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Payout method
        <select name="method" required className={fieldClass} defaultValue="Bank transfer">
          <option>Bank transfer</option>
          <option>USDT · TRC-20</option>
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Account number or wallet address
        <input name="destination" required minLength={6} maxLength={80} className={fieldClass} autoComplete="off" />
      </label>
      <Button type="submit" disabled={pending} className="hover:scale-100">
        {pending ? "Submitting…" : "Request withdrawal"}
      </Button>
      <p className="m-0 text-xs leading-relaxed text-muted">Funds are held from your Funding wallet while our team reviews the request. Rejected requests are returned in full.</p>
    </form>
  );
}
