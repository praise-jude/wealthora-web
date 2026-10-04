"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { previewValuation, resumeValuation, startValuation, type ValuationState } from "@/app/actions/valuations";
import { formatMoney } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";

export type ValuationRow = { id: string; when: string; pct: number; reason: string; holdings: number; before: number; after: number; status: string };

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Preview and apply a revaluation of every holding of this property, and see the history. */
export function ValuationPanel({ propertyId, history }: { propertyId: string; history: ValuationRow[] }) {
  const router = useRouter();
  const [pState, pSubmit, pPending] = useFormAction<ValuationState>(previewValuation.bind(null, propertyId));
  const [aState, aSubmit, aPending] = useFormAction<ValuationState>(startValuation.bind(null, propertyId));
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [pct, setPct] = useState("");
  useEffect(() => {
    if (aState?.success) router.refresh();
  }, [aState, router]);
  const preview = pState?.preview;

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 max-w-2xl text-xs leading-relaxed text-muted">
        Use this only when the property&apos;s value really changed, for example after an independent appraisal. It moves every member&apos;s holding in this property by the same percentage, tells each member, and is recorded with your reason. One revaluation can change values by up to 25% either way (above 10% needs a super admin).
      </p>
      <form onSubmit={pSubmit} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Change in value (%)
          <input name="pct" inputMode="decimal" required value={pct} onChange={(e) => setPct(e.target.value)} className={`${input} w-40`} placeholder="e.g. 2.5 or -1.2" autoComplete="off" />
        </label>
        <button type="submit" disabled={pPending} className="h-10 rounded-lg border border-line px-5 text-sm font-semibold hover:border-orange hover:text-orange disabled:opacity-60">
          {pPending ? "Checking…" : "Preview"}
        </button>
        {pState?.error && (
          <span role="alert" className="basis-full text-xs text-danger">
            {pState.error}
          </span>
        )}
      </form>

      {preview && (
        <form onSubmit={aSubmit} className="flex flex-col gap-3 rounded-lg border border-line p-4">
          <input type="hidden" name="pct" value={pct} />
          <p className="m-0 text-sm" data-testid="valuation-preview">
            This would change <strong>{preview.holdings}</strong> holding{preview.holdings === 1 ? "" : "s"} held by <strong>{preview.investors}</strong> member{preview.investors === 1 ? "" : "s"} by{" "}
            <strong>{preview.pct > 0 ? "+" : ""}{preview.pct}%</strong>: total value {formatMoney(preview.before)} → <strong>{formatMoney(preview.after)}</strong>.
          </p>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Basis for this valuation (kept in the audit log and shown to members)
            <input name="reason" required minLength={10} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={input} placeholder="e.g. Independent appraisal by XYZ Surveyors dated 12 Oct 2026" autoComplete="off" />
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="confirm" className="mt-1 size-4 accent-orange" />
            <span>I confirm this reflects a real change in the property&apos;s value and I want to apply it to every holding.</span>
          </label>
          <button type="submit" disabled={aPending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {aPending ? "Applying…" : "Apply to all holdings"}
          </button>
          {aState?.error && (
            <p role="alert" className="m-0 text-xs text-danger">
              {aState.error}
            </p>
          )}
          {aState?.success && (
            <p role="status" className="m-0 text-xs text-success">
              {aState.success}
            </p>
          )}
        </form>
      )}

      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-sm font-bold">Valuation history</h3>
        {history.length === 0 ? (
          <p className="m-0 text-xs text-muted">No revaluations yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft py-2.5 text-xs first:border-t-0">
                <strong className={h.pct < 0 ? "text-danger" : "text-success"}>
                  {h.pct > 0 ? "+" : ""}
                  {h.pct}%
                </strong>
                <span className="min-w-0 flex-1 basis-56 text-body">{h.reason}</span>
                <span className="text-muted">
                  {h.holdings} holdings · {formatMoney(h.before)} → {formatMoney(h.after)} · {h.when}
                </span>
                {h.status !== "done" && (
                  <button
                    type="button"
                    disabled={busy === h.id}
                    className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"
                    onClick={async () => {
                      setBusy(h.id);
                      await resumeValuation(h.id);
                      setBusy("");
                      router.refresh();
                    }}
                  >
                    {busy === h.id ? "Finishing…" : "Resume (not finished)"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
