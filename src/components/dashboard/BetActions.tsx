"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cashOutAction, createBookingAction } from "@/app/actions/bets";
import { K } from "@/lib/betting";
import { formatMoney } from "@/lib/format";

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);
const btn = "h-9 rounded-md border border-line px-4 text-xs font-semibold text-ink hover:border-orange hover:text-orange disabled:opacity-60";

/**
 * Buttons under an open bet: cash out (when an offer exists) and share the picks as a booking code.
 * Cash out asks twice, and the server pays the offer only if it is still at least what was shown here.
 */
export function BetActions({ betId, offer, selectionIds, demo }: { betId: string; offer: number | null; selectionIds: string[]; demo: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(offer);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error?: string; success?: string } | null>(null);
  const [code, setCode] = useState<string | null>(null);

  async function cash() {
    if (value === null) return;
    setBusy(true);
    const r = await cashOutAction(betId, value);
    setBusy(false);
    if (r?.success) {
      setNote({ success: r.success });
      setConfirming(false);
      setValue(null);
      router.refresh();
      return;
    }
    // The offer moved: show the new one and ask again. No offer at all: stop offering.
    if (typeof r?.value === "number") setValue(r.value);
    else {
      setValue(null);
      setConfirming(false);
    }
    setNote({ error: r?.error ?? "Couldn't cash out. Try again." });
  }

  async function share() {
    setBusy(true);
    const r = await createBookingAction(selectionIds);
    setBusy(false);
    if (r?.code) setCode(r.code);
    else setNote({ error: r?.error ?? "Couldn't make a booking code." });
  }

  return (
    <div className="flex flex-col gap-2.5 border-t border-line pt-3">
      {note?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">
          {note.error}
        </p>
      )}
      {note?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">
          {note.success}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {value !== null &&
          (confirming ? (
            <>
              <button type="button" disabled={busy} onClick={cash} className="h-9 rounded-md bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
                {busy ? "Cashing out…" : `Yes, cash out ${money(value)}${demo ? " (demo)" : ""}`}
              </button>
              <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={btn}>
                Keep my bet
              </button>
            </>
          ) : (
            <button type="button" onClick={() => { setNote(null); setConfirming(true); }} className="h-9 rounded-md border border-orange px-4 text-xs font-bold text-orange hover:bg-orange hover:text-white">
              Cash out {money(value)}
            </button>
          ))}
        {code ? (
          <span className="text-xs text-body">
            Booking code: <strong className="font-mono text-sm tracking-widest text-ink">{code}</strong>
            <button type="button" className="ml-2 font-semibold text-blue underline dark:text-series-actual" onClick={() => navigator.clipboard?.writeText(code)}>
              Copy
            </button>
          </span>
        ) : (
          selectionIds.length > 0 && (
            <button type="button" disabled={busy} onClick={share} className={btn}>
              Share as booking code
            </button>
          )
        )}
      </div>
      {confirming && value !== null && <p className="m-0 text-[11px] leading-relaxed text-muted">Cashing out ends this bet now for the amount shown. It can&apos;t be undone, and you get nothing more if the bet would have won.</p>}
    </div>
  );
}
