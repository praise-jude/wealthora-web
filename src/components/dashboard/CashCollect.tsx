"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelCashCodeAction, createCashCodeAction, type CashCodeState } from "@/app/actions/shop";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/landing/AuthForm";
import { useFormAction } from "@/lib/useFormAction";

/**
 * Collect cash from your agent: make a one-time code (the amount is held from the wallet), show it to the agent, get the cash.
 * The code is shown only when it is made; a waiting request can be cancelled, which returns the money.
 */
export function CashCollect({ disabledReason, twoStep, open }: { disabledReason?: string; twoStep: boolean; open: { amount: string; expires: string } | null }) {
  const [state, onSubmit, pending] = useFormAction<CashCodeState>(createCashCodeAction);
  // Held here so the code stays on screen while the page refreshes the balance around it.
  const [code, setCode] = useState<{ code: string; expires: string } | null>(null);
  const [note, setNote] = useState<CashCodeState>(undefined);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const [seen, setSeen] = useState(state);
  if (state !== seen) {
    setSeen(state);
    if (state?.code) {
      setCode({ code: state.code, expires: state.expires ?? "" });
      setNote(undefined);
    }
  }
  useEffect(() => {
    if (state?.code) router.refresh();
  }, [state, router]);

  async function cancel() {
    setBusy(true);
    const r = await cancelCashCodeAction();
    setBusy(false);
    setNote(r);
    if (r?.success) setCode(null);
    router.refresh();
  }

  if (disabledReason) return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">{disabledReason}</p>;

  const notice = (
    <>
      {(note?.error ?? state?.error) && (
        <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
          {note?.error ?? state?.error}
        </p>
      )}
      {note?.success && (
        <p role="status" className="m-0 rounded-lg border border-success/30 bg-success-tint px-4 py-3 text-sm text-success">
          {note.success}
        </p>
      )}
    </>
  );

  // Right after a code is made the page hasn't re-read the wallet yet: show the code anyway.
  const waiting = open ?? (code ? { amount: "Your money", expires: code.expires } : null);
  if (waiting)
    return (
      <div className="flex flex-col gap-3.5">
        {notice}
        <div className="flex flex-col gap-2 rounded-lg border border-peach bg-orange-tint p-4">
          <span className="text-sm font-bold">
            {waiting.amount} is held for cash collection until {waiting.expires}
          </span>
          {code ? (
            <>
              <span className="text-xs text-body">Show this code to your agent. Don&apos;t share it with anyone else, and only show it when you are at the counter.</span>
              <span className="font-mono text-3xl font-extrabold tracking-[0.2em]">{code.code}</span>
            </>
          ) : (
            <span className="text-xs leading-relaxed text-body">For your safety the code was shown only once. If you no longer have it, cancel this request (your money comes straight back) and make a new one.</span>
          )}
        </div>
        <Button variant="outline" size="sm" disabled={busy} onClick={cancel} className="w-fit hover:scale-100">
          {busy ? "Cancelling…" : "Cancel and return my money"}
        </Button>
      </div>
    );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
      {notice}
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Amount to collect (NGN)
        <input name="amount" inputMode="decimal" required className={fieldClass} placeholder="5,000" />
      </label>
      {twoStep && (
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Code from your authenticator app
          <input name="code" required autoComplete="one-time-code" maxLength={20} className={`${fieldClass} font-mono tracking-widest`} placeholder="123456" />
        </label>
      )}
      <Button type="submit" disabled={pending} className="hover:scale-100">
        {pending ? "Working…" : "Get my cash code"}
      </Button>
      <p className="m-0 text-xs leading-relaxed text-muted">The amount is held from your Funding wallet and you get an 8-digit code that lasts 30 minutes. Your agent enters it and pays you in cash. If it isn&apos;t used, the money comes back to your wallet.</p>
    </form>
  );
}
