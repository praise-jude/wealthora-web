"use client";

import { useRef, useState, type FormEvent } from "react";
import { decideWithdrawal } from "@/app/actions/withdrawals";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import type { Risk, Withdrawal, WithdrawalStatus } from "@/lib/types";

const riskTone: Record<Risk, Tone> = { Low: "success", Medium: "warning", High: "danger" };
type Decision = "approve" | "reject";

const cols = "grid grid-cols-[1.2fr_1.6fr_1fr_1fr_1fr_1.4fr] items-center gap-3 px-5";

const doneText: Partial<Record<WithdrawalStatus, [string, string]>> = {
  approved: ["Approved · logged", "text-success"],
  rejected: ["Rejected · logged", "text-danger"],
};

/**
 * Withdrawals awaiting review. Decisions call a server action that checks RBAC (withdrawals.review),
 * requires a reason, writes the audit log, and enforces a second approver above the threshold.
 */
export function WithdrawalsTable({
  rows,
  threshold,
  canDecide,
  title = "Withdrawals awaiting review",
}: {
  rows: Withdrawal[];
  threshold: number;
  canDecide: boolean;
  title?: string;
}) {
  // Keep rows decided in this session on screen (showing "· logged") even after the server list refreshes.
  const [shown] = useState(rows);
  const [status, setStatus] = useState<Record<string, WithdrawalStatus>>({});
  const [dialog, setDialog] = useState<{ row: Withdrawal; decision: Decision } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const display = [...shown, ...rows.filter((r) => !shown.some((s) => s.id === r.id))].map((r) => {
    const fresh = rows.find((x) => x.id === r.id) ?? r;
    return { ...fresh, status: status[r.id] ?? fresh.status };
  });

  function open(row: Withdrawal, decision: Decision) {
    setError(null);
    setDialog({ row, decision });
    dialogRef.current?.showModal();
  }
  function close() {
    dialogRef.current?.close();
    setDialog(null);
  }

  // Plain async handler (not a transition): React queues transitions, and a pending page refresh would block the next decision.
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await decideWithdrawal(form);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setStatus((s) => ({ ...s, [String(form.get("id"))]: res.status }));
      close();
    } catch {
      setError("Couldn't reach the server. Nothing was changed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-lg border border-line bg-card" aria-labelledby="wdr-title">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-4">
        <h2 id="wdr-title" className="m-0 text-base font-bold">
          {title}
        </h2>
        <span className="text-xs text-muted">Above {formatMoney(threshold)} require second approver</span>
      </div>
      {display.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-sm text-muted">No withdrawals are waiting for review.</p>
      ) : (
        <div className="overflow-x-auto">
          <div role="table" aria-labelledby="wdr-title" className="flex min-w-[760px] flex-col">
            <div role="row" className={`${cols} bg-field py-2.5 text-[11px] font-bold tracking-[.06em] text-muted`}>
              {["REFERENCE", "USER", "AMOUNT", "METHOD", "RISK", "ACTION"].map((h) => (
                <span key={h} role="columnheader">
                  {h}
                </span>
              ))}
            </div>
            {display.map((r) => {
              const done = doneText[r.status];
              const awaiting = r.status === "awaiting_second_approval";
              const blockedSecond = awaiting && (r.firstApprovedByViewer || status[r.id] === "awaiting_second_approval");
              return (
                <div key={r.id} role="row" className={`${cols} border-t border-line-soft py-3 text-[13px]`}>
                  <span role="cell" className="font-mono text-body">
                    {r.ref}
                  </span>
                  <div role="cell" className="flex flex-col">
                    <span className="font-semibold">{r.user}</span>
                    <span className="text-xs text-muted">{r.kycLevel}</span>
                  </div>
                  <span role="cell" className="font-bold">
                    {formatMoney(r.amount)}
                    {r.amount > threshold && <span className="block text-[11px] font-semibold text-warning">2nd approver</span>}
                  </span>
                  <span role="cell">{r.method}</span>
                  <span role="cell">
                    <StatusBadge tone={riskTone[r.risk]}>{r.risk}</StatusBadge>
                  </span>
                  <div role="cell">
                    {done ? (
                      <span className={`text-xs font-semibold ${done[1]}`}>{done[0]}</span>
                    ) : blockedSecond ? (
                      <span className="text-xs font-semibold text-blue dark:text-series-actual">1st approval · awaiting 2nd</span>
                    ) : !canDecide ? (
                      <span className="text-xs text-muted">{awaiting ? "Awaiting 2nd approval" : "Under review"}</span>
                    ) : (
                      <div className="flex flex-col gap-1">
                        {awaiting && <span className="text-[11px] font-semibold text-blue dark:text-series-actual">1st: {r.firstApprover}</span>}
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => open(r, "approve")}
                            className="h-[30px] rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => open(r, "reject")}
                            className="h-[30px] rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <dialog
        ref={dialogRef}
        onClose={() => setDialog(null)}
        className="m-auto w-[min(440px,calc(100vw-32px))] rounded-lg border border-line bg-card p-0 text-ink shadow-float backdrop:bg-black/50"
      >
        {dialog && (
          <form onSubmit={submit} className="flex flex-col gap-4 p-6">
            <input type="hidden" name="id" value={dialog.row.id} />
            <input type="hidden" name="decision" value={dialog.decision} />
            <div className="flex flex-col gap-1">
              <h3 className="m-0 text-lg font-bold">
                {dialog.decision === "approve" ? "Approve" : "Reject"} {dialog.row.ref}
              </h3>
              <p className="m-0 text-sm text-body">
                {dialog.row.user} · {formatMoney(dialog.row.amount)} · {dialog.row.method}
              </p>
              {dialog.decision === "approve" && dialog.row.amount > threshold && (
                <p className="m-0 mt-1 rounded-md bg-orange-tint px-3 py-2 text-xs text-warning">
                  {dialog.row.status === "pending_review"
                    ? "This is above the threshold. Your approval is the first of two; a different admin must give the second."
                    : `Second approval. First approval was given by ${dialog.row.firstApprover}.`}
                </p>
              )}
              {dialog.decision === "reject" && <p className="m-0 mt-1 text-xs text-muted">Held funds are returned to the user&apos;s Funding wallet.</p>}
            </div>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Reason (stored in the audit log)
              <textarea
                name="reason"
                required
                minLength={5}
                maxLength={500}
                rows={3}
                autoFocus
                className="rounded-xl border border-line bg-field px-3 py-2 text-sm font-normal text-ink focus:border-orange focus:outline-none"
              />
            </label>
            {error && (
              <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="h-10 rounded-lg border border-line bg-card px-4 text-sm font-semibold text-ink">
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className={`h-10 rounded-lg px-4 text-sm font-semibold text-white disabled:opacity-60 ${dialog.decision === "approve" ? "bg-blue hover:bg-blue-800" : "bg-danger"}`}
              >
                {pending ? "Saving…" : dialog.decision === "approve" ? "Confirm approval" : "Confirm rejection"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
