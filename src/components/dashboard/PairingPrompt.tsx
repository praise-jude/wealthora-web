"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { acceptPairing } from "@/app/actions/bank";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import type { BankDetails } from "@/lib/types";

const KEY = "pair-later";
const readLater = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as string[];
  } catch {
    return [];
  }
};

/**
 * Pop-up shown on dashboard pages when an admin assigns the member a deposit account. The member reads the details and
 * accepts; until then they can't submit a transfer to it. "Later" hides it for this browser session only.
 */
export function PairingPrompt({ pairings }: { pairings: BankDetails[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = pairings[0];
  // A different account or amount for the same member counts as a NEW assignment, so an earlier "Later" doesn't hide it.
  const currentId = current ? `${current.pairingId}|${current.accountId}|${current.expectedAmount ?? ""}` : undefined;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (!currentId) {
      if (d.open) d.close();
      return;
    }
    if (readLater().includes(currentId)) {
      if (d.open) d.close();
      return;
    }
    if (!d.open) d.showModal();
  }, [currentId]);

  async function accept() {
    if (!current) return;
    setBusy(true);
    setError("");
    const r = await acceptPairing(current.pairingId);
    setBusy(false);
    if (r?.error) setError(r.error);
    else {
      ref.current?.close();
      router.refresh();
    }
  }

  function later() {
    if (!current) return;
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...readLater(), currentId]));
    } catch {
      // storage blocked: it simply comes back on the next page
    }
    ref.current?.close();
  }

  const money = current?.expectedAmount ? formatMoney(current.expectedAmount, current.currency as CurrencyCode) : null;

  return (
    <dialog ref={ref} onCancel={(e) => e.preventDefault()} aria-labelledby="pair-title" className="m-auto w-[min(92vw,460px)] rounded-2xl border border-line bg-card p-0 text-ink shadow-card backdrop:bg-black/60">
      {current && (
        <div className="flex flex-col gap-4 p-6">
          <h2 id="pair-title" className="m-0 text-lg font-extrabold">
            New deposit account for you
          </h2>
          <p className="m-0 text-sm leading-relaxed text-body">
            Wealthora Bet has assigned you an account to pay {money ? <strong>{money}</strong> : `your ${current.currency} deposits`} into. Please check the details, then accept.
          </p>
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 rounded-lg bg-field p-4 text-sm">
            <dt className="text-muted">Bank</dt>
            <dd className="m-0 font-semibold">{current.bankName}</dd>
            <dt className="text-muted">Account number</dt>
            <dd className="m-0 font-mono font-semibold">{current.accountNumber}</dd>
            <dt className="text-muted">Account name</dt>
            <dd className="m-0 font-semibold">{current.accountName}</dd>
            {money && (
              <>
                <dt className="text-muted">Amount</dt>
                <dd className="m-0 font-semibold">{money}</dd>
              </>
            )}
            <dt className="text-muted">Narration</dt>
            <dd className="m-0 font-mono font-semibold">{current.reference}</dd>
          </dl>
          <p className="m-0 text-xs leading-relaxed text-muted">Pay only from a bank account in your own name and include the narration above. Never pay an account you weren&apos;t shown here.</p>
          {error && (
            <p role="alert" className="m-0 text-xs text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={accept} className="h-11 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
              {busy ? "Accepting…" : "Accept this account"}
            </button>
            <button type="button" onClick={later} className="h-11 rounded-lg border border-line px-5 text-sm font-semibold hover:border-orange hover:text-orange">
              Later
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
