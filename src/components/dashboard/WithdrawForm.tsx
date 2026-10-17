"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { requestWithdrawal, type WithdrawRequestState } from "@/app/actions/withdrawals";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";
import { useFormAction } from "@/lib/useFormAction";
import { formatMoney } from "@/lib/format";
import type { LocalInfo } from "./CardDeposit";

export function WithdrawForm({ disabledReason, twoStep, local }: { disabledReason?: string; twoStep?: boolean; local?: LocalInfo | null }) {
  const [state, onSubmit, pending] = useFormAction<WithdrawRequestState>(requestWithdrawal);
  const formRef = useRef<HTMLFormElement>(null);
  const [method, setMethod] = useState(local ? "Mobile money" : "Bank transfer");
  const [typed, setTyped] = useState("");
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
  const momo = method === "Mobile money" && Boolean(local);
  // Mobile money amounts are typed in the member's own money and taken from the naira wallet at the admin rate (rounded down).
  const cost = momo && local && /^\d{1,9}(\.\d{1,2})?$/.test(typed.replace(/,/g, "")) ? Math.floor((Math.round(Number(typed.replace(/,/g, "")) * 100) * local.fx) / 100) / 100 : null;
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
        Amount ({momo && local ? local.currency : "NGN"})
        <input name="amount" inputMode="decimal" required className={fieldClass} placeholder={momo ? "200" : "50,000"} value={typed} onChange={(e) => setTyped(e.target.value)} />
        {cost !== null && local && <span className="text-xs font-normal text-muted">Takes {formatMoney(cost)} from your wallet (₦{local.fx.toLocaleString("en-US")} per 100 {local.currency}).</span>}
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Payout method
        <select name="method" required className={fieldClass} value={method} onChange={(e) => setMethod(e.target.value)}>
          {local ? <option>Mobile money</option> : <option>Bank transfer</option>}
          <option>USDT · TRC-20</option>
        </select>
      </label>
      {momo && local && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Network
          <select name="network" required className={fieldClass} defaultValue={local.momo[0]}>
            {local.momo.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {bank && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Bank name
          <input name="bankName" required maxLength={100} className={fieldClass} placeholder="e.g. GTBank" autoComplete="off" />
        </label>
      )}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {bank ? "Account number" : momo ? "Mobile money number" : "TRON (TRC-20) wallet address"}
        <input
          name="destination"
          required
          minLength={bank ? 10 : momo ? 9 : 34}
          maxLength={bank ? 10 : momo ? 16 : 34}
          inputMode={bank ? "numeric" : momo ? "tel" : "text"}
          className={`${fieldClass} font-mono`}
          autoComplete="off"
          placeholder={bank ? "10 digits" : momo && local ? (local.currency === "KES" ? "0712 345 678" : "024 123 4567") : "T…"}
        />
      </label>
      {(bank || momo) && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          {momo ? "Name on the mobile money account" : "Account name"}
          <input name="accountName" required maxLength={150} className={fieldClass} placeholder={momo ? "As registered with the network" : "As your bank shows it"} autoComplete="off" />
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
