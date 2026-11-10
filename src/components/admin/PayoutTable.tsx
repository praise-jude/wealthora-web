"use client";

import { useRef, useState, type FormEvent } from "react";
import { FaCopy } from "react-icons/fa6";
import { sendPayoutAction, settleWithdrawal } from "@/app/actions/withdrawals";
import { formatMoney } from "@/lib/format";
import type { Withdrawal } from "@/lib/types";

type Outcome = "paid" | "return";

/**
 * Approved withdrawals waiting for the actual payout. The admin sends the money (bank transfer / USDT), then records the
 * payout reference here. If the payout can’t be made, the held funds go back to the member’s wallet.
 */
export function PayoutTable({ rows, provider = null }: { rows: Withdrawal[]; /** The connected payout provider (Korapay / Paystack): bank payouts can be sent from here. */ provider?: string | null }) {
  const [shown] = useState(rows);
  const [done, setDone] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<{ row: Withdrawal; outcome: Outcome } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const display = [...shown, ...rows.filter((r) => !shown.some((s) => s.id === r.id))];

  function open(row: Withdrawal, outcome: Outcome) {
    setError(null);
    setDialog({ row, outcome });
    dialogRef.current?.showModal();
  }
  function close() {
    dialogRef.current?.close();
    setDialog(null);
  }
  // Two presses (Pay now, then Confirm) instead of a browser pop-up, which Chrome can silently block. Errors show on the row.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [payNote, setPayNote] = useState<Record<string, { ok: boolean; text: string }>>({});
  async function payNow(row: Withdrawal) {
    setConfirming(null);
    setPending(true);
    try {
      const res = await sendPayoutAction(row.id);
      if (res.ok) {
        setDone((d) => ({ ...d, [row.id]: "Sent" }));
        setPayNote((n) => ({ ...n, [row.id]: { ok: true, text: res.message } }));
      } else setPayNote((n) => ({ ...n, [row.id]: { ok: false, text: res.error } }));
    } catch {
      setPayNote((n) => ({ ...n, [row.id]: { ok: false, text: "Couldn't reach the server. Nothing was paid. Please try again." } }));
    } finally {
      setPending(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await settleWithdrawal(form);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDone((d) => ({ ...d, [String(form.get("id"))]: res.message }));
      close();
    } catch {
      setError("Couldn’t reach the server. Nothing was changed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-lg border border-line bg-card" aria-labelledby="payout-title">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-4">
        <h2 id="payout-title" className="m-0 text-base font-bold">
          Approved: waiting to be paid ({display.filter((r) => !done[r.id]).length})
        </h2>
        <span className="text-xs text-muted">Send the money, then record the reference</span>
      </div>
      {display.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-sm text-muted">No approved withdrawals are waiting for payout.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {display.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 border-t border-line-soft px-5 py-4 first:border-t-0 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 flex-col gap-1 text-[13px]">
                <span className="font-semibold">
                  {r.user} <span className="font-normal text-muted">· {formatMoney(r.amount)} · {r.method}</span>
                </span>
                <span className="text-xs text-muted">
                  <span className="font-mono">{r.ref}</span> · approved by {r.decidedBy ?? "—"}
                </span>
                {r.destination ? (
                  <span className="flex items-start gap-2 break-all rounded-md bg-field px-2.5 py-1.5 text-xs">
                    <span className="flex-1 font-mono text-ink">{r.destination}</span>
                    <button
                      type="button"
                      aria-label="Copy payout details"
                      onClick={() => navigator.clipboard?.writeText(r.destination ?? "").catch(() => {})}
                      className="flex-none text-orange hover:text-blue"
                    >
                      <FaCopy aria-hidden />
                    </button>
                  </span>
                ) : (
                  <span className="text-xs text-warning">Payout details were not recorded for this older request. Contact the member before paying.</span>
                )}
                {payNote[r.id] && (
                  <span role={payNote[r.id]!.ok ? "status" : "alert"} className={`rounded-md px-2.5 py-1.5 text-xs ${payNote[r.id]!.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>
                    {payNote[r.id]!.text}
                  </span>
                )}
              </div>
              <div className="flex flex-none items-center gap-2">
                {done[r.id] ? (
                  <span className={`text-xs font-semibold ${done[r.id] === "Paid" || done[r.id] === "Sent" ? "text-success" : "text-warning"}`}>{done[r.id]} · logged</span>
                ) : (
                  <>
                    {provider && r.method.startsWith("Bank") && (confirming === r.id ? (
                      <>
                        <button type="button" disabled={pending} onClick={() => payNow(r)} className="h-[30px] rounded-md bg-success px-3 text-xs font-bold text-white disabled:opacity-60">
                          {pending ? "Sending…" : `Confirm: send ${formatMoney(r.amount)}`}
                        </button>
                        <button type="button" disabled={pending} onClick={() => setConfirming(null)} className="h-[30px] rounded-md border border-line px-3 text-xs font-semibold">
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" disabled={pending} onClick={() => { setConfirming(r.id); setPayNote((n) => ({ ...n, [r.id]: { ok: true, text: `${provider} checks the account name with the bank first, then sends the money.` } })); }} className="h-[30px] rounded-md bg-orange px-3 text-xs font-bold text-white hover:bg-blue disabled:opacity-60">
                        Pay now with {provider}
                      </button>
                    ))}
                    <button type="button" onClick={() => open(r, "paid")} className="h-[30px] rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800">
                      Mark as paid
                    </button>
                    <button type="button" onClick={() => open(r, "return")} className="h-[30px] rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger">
                      Can&apos;t pay: return
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <dialog ref={dialogRef} onClose={() => setDialog(null)} className="m-auto w-[min(480px,calc(100vw-32px))] rounded-lg border border-line bg-card p-0 text-ink shadow-float backdrop:bg-black/50">
        {dialog && (
          <form onSubmit={submit} className="flex flex-col gap-4 p-6">
            <input type="hidden" name="id" value={dialog.row.id} />
            <input type="hidden" name="outcome" value={dialog.outcome} />
            <div className="flex flex-col gap-1">
              <h3 className="m-0 text-lg font-bold">
                {dialog.outcome === "paid" ? "Record payout" : "Return to wallet"} · {dialog.row.ref}
              </h3>
              <p className="m-0 text-sm text-body">
                {dialog.row.user} · {formatMoney(dialog.row.amount)}
              </p>
              {dialog.outcome === "return" && <p className="m-0 mt-1 text-xs text-muted">The held funds go back to the member&apos;s Funding wallet and they are told why.</p>}
            </div>
            {dialog.outcome === "paid" ? (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Payout reference
                <input
                  name="reference"
                  required
                  minLength={4}
                  maxLength={100}
                  autoFocus
                  className="h-11 rounded-xl border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none"
                  placeholder="Bank transfer reference or USDT transaction hash"
                />
              </label>
            ) : (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Reason (the member sees this)
                <textarea
                  name="reason"
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                  autoFocus
                  className="rounded-xl border border-line bg-field px-3 py-2 text-sm font-normal text-ink focus:border-orange focus:outline-none"
                  placeholder="e.g. The account number could not be verified"
                />
              </label>
            )}
            {error && (
              <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="h-10 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink">
                Cancel
              </button>
              <button type="submit" disabled={pending} className={`h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60 ${dialog.outcome === "paid" ? "bg-blue hover:bg-blue-800" : "bg-danger"}`}>
                {pending ? "Saving…" : dialog.outcome === "paid" ? "Confirm paid" : "Return funds"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
