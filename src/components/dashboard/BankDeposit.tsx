"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaCheck, FaCircleExclamation, FaCopy } from "react-icons/fa6";
import { acceptPairing, getMyBankAccount, submitBankDeposit, type BankClaimState } from "@/app/actions/bank";
import { fieldClass } from "@/components/landing/AuthForm";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";
import type { BankDetails, DepositStatus, MyBankDeposit } from "@/lib/types";

const statusTone: Record<DepositStatus, [Tone, string]> = {
  pending_review: ["warning", "Under review"],
  awaiting_second_approval: ["info", "Under review"],
  credited: ["success", "Credited"],
  rejected: ["danger", "Not credited"],
};

function CopyField({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-field px-3 py-2.5">
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-muted">{label}</span>
        <span className={`break-all text-[15px] font-semibold text-ink ${mono ? "font-mono tracking-wide" : ""}`}>{value}</span>
      </div>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            /* clipboard blocked: the value is selectable text */
          }
        }}
        className="inline-flex size-9 flex-none items-center justify-center rounded-full bg-orange text-white transition-colors duration-300 hover:bg-blue"
        aria-label={`Copy ${label}`}
      >
        {copied ? <FaCheck aria-hidden /> : <FaCopy aria-hidden />}
      </button>
    </div>
  );
}

/** Bank transfer in one currency: shows the account this member is paired with, then takes the "I've paid" claim. */
export function BankDeposit({ currency, deposits }: { currency: string; deposits: MyBankDeposit[] }) {
  const [details, setDetails] = useState<BankDetails | null | undefined>(undefined);
  const [state, onSubmit, pending] = useFormAction<BankClaimState>(submitBankDeposit);
  const formRef = useRef<HTMLFormElement>(null);
  const router = useRouter();

  useEffect(() => {
    let live = true;
    getMyBankAccount(currency)
      .then((d) => live && setDetails(d))
      .catch(() => live && setDetails(null));
    return () => {
      live = false;
    };
  }, [currency]);

  useEffect(() => {
    if (state?.success) {
      formRef.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  const mine = deposits.filter((d) => d.currency === currency);
  const money = (n: number) => formatMoney(n, currency as CurrencyCode);

  if (details === undefined) return <Skeleton className="h-56" />;
  if (details === null)
    return <p className="m-0 rounded-lg border border-peach bg-orange-tint px-4 py-3 text-sm text-body">Bank transfers in {currency} aren&apos;t available right now. Please use another method or contact support.</p>;

  if (details.pairingPending)
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-peach bg-orange-tint px-4 py-4 text-sm text-body">
        <p className="m-0">An admin assigned you a {currency} deposit account. Please accept it to see the details and start paying.</p>
        <button
          type="button"
          className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue"
          onClick={async () => {
            await acceptPairing(details.pairingId);
            const d = await getMyBankAccount(currency);
            setDetails(d);
            router.refresh();
          }}
        >
          Accept this account
        </button>
      </div>
    );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-body">
          Transfer {currency} from your own bank to <strong>your Wealthora Bet deposit account</strong> below. This account is paired with you.
        </p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3">
          <CopyField label="Bank" value={details.bankName} />
          {details.expectedAmount ? <CopyField label="Amount to pay" value={money(details.expectedAmount)} /> : null}
          <CopyField label="Account number" value={details.accountNumber} mono />
          <CopyField label="Account name" value={details.accountName} />
          <CopyField label="Payment reference (put this in the narration)" value={details.reference} mono />
        </div>
        {details.note && <p className="m-0 text-xs text-muted">{details.note}</p>}
        <p className="m-0 flex items-start gap-2 rounded-md bg-orange-tint px-3 py-2 text-xs leading-relaxed text-warning">
          <FaCircleExclamation className="mt-0.5 flex-none" aria-hidden />
          Pay only from an account in <strong>your own name</strong>, and always include the reference above so we can match your payment. Third-party payments may be returned.
        </p>
      </div>

      <form ref={formRef} onSubmit={onSubmit} className="flex flex-col gap-3.5 border-t border-line pt-5">
        <h3 className="m-0 text-base font-bold">After you&apos;ve paid</h3>
        <p className="m-0 text-sm leading-relaxed text-body">
          Tell us about your transfer. Our team confirms it on the bank statement, then credits your Funding wallet. Nothing is credited until it is confirmed.
        </p>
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
        <input type="hidden" name="currency" value={currency} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-3.5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Amount sent ({currency})
            <input name="amount" inputMode="decimal" required className={fieldClass} placeholder="250000" autoComplete="off" defaultValue={details.expectedAmount ? String(details.expectedAmount) : undefined} />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Name on the account you paid from
            <input name="senderName" required minLength={2} maxLength={150} className={fieldClass} autoComplete="off" />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Transaction reference / session ID
          <input name="reference" required minLength={6} maxLength={100} className={fieldClass} autoComplete="off" placeholder="From your bank app or receipt" />
        </label>
        <Button type="submit" disabled={pending} className="w-fit hover:scale-100">
          {pending ? "Submitting…" : "I’ve paid"}
        </Button>
      </form>

      {mine.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-5">
          <h3 className="m-0 mb-1 text-base font-bold">Your {currency} bank deposits</h3>
          <ul className="m-0 list-none p-0">
            {mine.map((d) => {
              const [tone, label] = statusTone[d.status];
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-3 border-t border-line-soft py-2.5 text-sm">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{money(d.amount)}</span>
                    <span className="text-xs text-muted">
                      <span className="font-mono">{d.reference}</span> · {d.createdAt}
                      {d.status === "rejected" && d.reason ? ` · ${d.reason}` : ""}
                    </span>
                  </div>
                  {d.credited != null && <span className="font-bold text-success">+{formatMoney(d.credited)}</span>}
                  <StatusBadge tone={tone}>{label}</StatusBadge>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
