"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { requestWithdrawal, type WithdrawRequestState } from "@/app/actions/withdrawals";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";
import { useFormAction } from "@/lib/useFormAction";

export function WithdrawForm({ disabledReason, twoStep }: { disabledReason?: string; twoStep?: boolean }) {
  const [state, onSubmit, pending] = useFormAction<WithdrawRequestState>(requestWithdrawal);
  const formRef = useRef<HTMLFormElement>(null);
  const [method, setMethod] = useState("Bank transfer");
  const router = useRouter();
  // Show the success message instantly, then refresh balances in the background.
  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  if (disabledReason) return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">{disabledReason}</p>;

  const bank = method === "Bank transfer";
  return (
    <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3.5">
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
        <select name="method" required className={fieldClass} value={method} onChange={(e) => setMethod(e.target.value)}>
          <option>Bank transfer</option>
          <option>USDT · TRC-20</option>
        </select>
      </label>
      {bank && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Bank name
          <input name="bankName" required maxLength={100} className={fieldClass} placeholder="e.g. GTBank" autoComplete="off" />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {bank ? "Account number" : "TRON (TRC-20) wallet address"}
        <input
          name="destination"
          required
          minLength={bank ? 10 : 34}
          maxLength={bank ? 10 : 34}
          inputMode={bank ? "numeric" : "text"}
          className={`${fieldClass} font-mono`}
          autoComplete="off"
          placeholder={bank ? "10 digits" : "T…"}
        />
      </label>
      {bank && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Account name
          <input name="accountName" required maxLength={150} className={fieldClass} placeholder="As your bank shows it" autoComplete="off" />
          <span className="text-xs font-normal text-muted">Must be an account in your own name.</span>
        </label>
      )}
      {twoStep && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Code from your authenticator app
          <input name="code" required autoComplete="one-time-code" maxLength={20} className={`${fieldClass} font-mono tracking-widest`} placeholder="123456" />
          <span className="text-xs font-normal text-muted">Two-step login is on, so every withdrawal needs a fresh code.</span>
        </label>
      )}
      <Button type="submit" disabled={pending} className="hover:scale-100">
        {pending ? "Submitting…" : "Request withdrawal"}
      </Button>
      <p className="m-0 text-xs leading-relaxed text-muted">Funds are held from your Funding wallet while our team reviews the request. Rejected requests are returned in full.</p>
    </form>
  );
}
