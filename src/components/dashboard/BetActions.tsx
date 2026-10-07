"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { autoCashOutAction, cashOutAction } from "@/app/actions/bets";
import { CASHOUT_PORTIONS, K } from "@/lib/betting";
import { formatMoney } from "@/lib/format";

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);
const btn = "h-9 rounded-md border border-line px-3 text-xs font-semibold text-ink no-underline hover:border-orange hover:text-orange disabled:opacity-60 inline-flex items-center";
const portionLabel: Record<number, string> = { 2500: "¼", 5000: "½", 7500: "¾", 10000: "All" };

/**
 * Under an open bet: cash out all or part of it (when an offer exists), set an automatic cash-out amount, and Edit Bet.
 * Cash out asks twice, and the server pays only if the offer is still at least what was shown here.
 */
export function BetActions({ betId, offer, demo, editable, autoCashout }: { betId: string; offer: number | null; demo: boolean; editable: boolean; autoCashout: number | null }) {
  const router = useRouter();
  const [value, setValue] = useState(offer);
  const [portion, setPortion] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ error?: string; success?: string } | null>(null);
  const [autoOpen, setAutoOpen] = useState(false);
  const [auto, setAuto] = useState(autoCashout ? String(autoCashout / K) : "");

  const amount = value !== null && portion !== null ? Math.floor((value * portion) / 10_000) : 0;

  async function cash() {
    if (value === null || portion === null) return;
    setBusy(true);
    const r = await cashOutAction(betId, amount, portion);
    setBusy(false);
    if (r?.success) {
      setNote({ success: r.success });
      setPortion(null);
      router.refresh();
      return;
    }
    // The offer moved: show the new one and ask again. No offer at all: stop offering.
    if (typeof r?.value === "number" && portion) setValue(Math.ceil((r.value * 10_000) / portion));
    else {
      setValue(null);
      setPortion(null);
    }
    setNote({ error: r?.error ?? "Couldn't cash out. Try again." });
  }

  async function saveAuto(text: string) {
    setBusy(true);
    const r = await autoCashOutAction(betId, text);
    setBusy(false);
    setNote(r?.success ? { success: r.success } : { error: r?.error ?? "Couldn't save." });
    if (r?.success) {
      setAutoOpen(false);
      router.refresh();
    }
  }

  if (value === null && !editable && !note) return null;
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
          (portion !== null ? (
            <>
              <button type="button" disabled={busy} onClick={cash} className="h-9 rounded-md bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
                {busy ? "Cashing out…" : `Yes, cash out ${portion === 10_000 ? "all" : portionLabel[portion]} for ${money(amount)}${demo ? " (demo)" : ""}`}
              </button>
              <button type="button" disabled={busy} onClick={() => setPortion(null)} className={btn}>
                Keep my bet
              </button>
            </>
          ) : (
            <>
              <span className="text-xs font-semibold text-muted">Cash out {money(value)}:</span>
              {CASHOUT_PORTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setNote(null);
                    setPortion(p);
                  }}
                  className={p === 10_000 ? "h-9 rounded-md border border-orange px-3 text-xs font-bold text-orange hover:bg-orange hover:text-white" : btn}
                >
                  {portionLabel[p]}
                </button>
              ))}
              <button type="button" onClick={() => setAutoOpen((o) => !o)} className={btn}>
                {autoCashout ? `Auto at ${money(autoCashout)}` : "Auto cash out"}
              </button>
            </>
          ))}
        {editable && (
          <Link href={`/dashboard/sports?edit=${betId}`} prefetch={false} className={btn}>
            Edit bet
          </Link>
        )}
      </div>
      {autoOpen && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void saveAuto(auto);
          }}
        >
          <label className="flex items-center gap-2 text-xs">
            Cash out automatically when the offer reaches ₦
            <input value={auto} onChange={(e) => setAuto(e.target.value)} inputMode="decimal" className="h-9 w-28 rounded-md border border-line bg-field px-2 text-sm text-ink focus:border-orange focus:outline-none" />
          </label>
          <button type="submit" disabled={busy} className={btn}>
            Save
          </button>
          {autoCashout && (
            <button type="button" disabled={busy} onClick={() => saveAuto("")} className={btn}>
              Switch off
            </button>
          )}
        </form>
      )}
      {portion !== null && value !== null && (
        <p className="m-0 text-[11px] leading-relaxed text-muted">
          {portion === 10_000 ? "Cashing out ends this bet now for the amount shown." : "You get this amount now and the rest of the bet keeps running."} It can&apos;t be undone.
        </p>
      )}
    </div>
  );
}
