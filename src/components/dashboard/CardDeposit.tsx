"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FaLock } from "react-icons/fa6";
import { confirmCardPayment, startCardPayment, type CardPayState, type ConfirmResult } from "@/app/actions/card";
import { fieldClass } from "@/components/landing/AuthForm";
import { Button } from "@/components/ui/Button";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import type { CardPaymentView } from "@/server/queries/cards";

const tone: Record<string, [Tone, string]> = {
  success: ["success", "Credited"],
  pending: ["warning", "Not completed"],
  failed: ["danger", "Failed"],
};

/** Instant NGN payment through Paystack (card, bank transfer, USSD). Credited only after Paystack confirms. */
export function CardDeposit({ payments, returnRef }: { payments: CardPaymentView[]; returnRef?: string }) {
  const [state, action, pending] = useActionState<CardPayState, FormData>(startCardPayment, undefined);
  const [result, setResult] = useState<ConfirmResult | null>(null);
  const router = useRouter();

  // Returning from Paystack: ask the server to confirm (it checks with Paystack directly), then clean the URL.
  useEffect(() => {
    if (!returnRef) return;
    let live = true;
    confirmCardPayment(returnRef)
      .then((r) => {
        if (!live) return;
        setResult(r);
        router.replace("/dashboard/wallet");
        router.refresh();
      })
      .catch(() => live && setResult({ state: "pending", message: "We couldn't check the payment just now. If you were charged, it will be credited automatically." }));
    return () => {
      live = false;
    };
  }, [returnRef, router]);

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-sm text-body">
        Pay in naira with your card, bank transfer or USSD. It&apos;s credited to your Funding wallet within moments of Paystack confirming it.
      </p>

      {returnRef && !result && <p className="m-0 rounded-lg border border-line bg-field px-4 py-3 text-sm text-body">Checking your payment…</p>}
      {result && (
        <p
          role="status"
          className={`m-0 rounded-lg border px-4 py-3 text-sm ${result.state === "credited" ? "border-success/30 bg-success-tint text-success" : result.state === "pending" ? "border-peach bg-orange-tint text-warning" : "border-danger/30 bg-danger-tint text-danger"}`}
        >
          {result.message}
        </p>
      )}

      <form action={action} className="flex flex-col gap-3.5">
        {state?.error && (
          <p role="alert" className="m-0 rounded-lg border border-danger/30 bg-danger-tint px-4 py-3 text-sm text-danger">
            {state.error}
          </p>
        )}
        <label className="flex max-w-sm flex-col gap-1.5 text-sm font-semibold">
          Amount (NGN)
          <input name="amount" inputMode="decimal" required className={fieldClass} placeholder="50,000" autoComplete="off" />
        </label>
        <Button type="submit" disabled={pending} className="w-fit hover:scale-100">
          <FaLock aria-hidden />
          {pending ? "Opening secure checkout…" : "Pay securely"}
        </Button>
        <p className="m-0 text-xs leading-relaxed text-muted">You&apos;ll be taken to Paystack&apos;s secure page. We never see or store your card details.</p>
      </form>

      {payments.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-5">
          <h3 className="m-0 mb-1 text-base font-bold">Your online payments</h3>
          <ul className="m-0 list-none p-0">
            {payments.map((p) => {
              const [t, label] = tone[p.status] ?? ["neutral" as Tone, p.status];
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{formatMoney(p.amount)}</span>
                    <span className="text-xs text-muted">
                      <span className="font-mono">{p.reference}</span> · {p.createdAt}
                      {p.channel ? ` · ${p.channel}` : ""}
                    </span>
                  </div>
                  <StatusBadge tone={t}>{label}</StatusBadge>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
