"use client";

import { useRef, useState, type FormEvent } from "react";
import { decideBankDeposit } from "@/app/actions/bank";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import type { AdminBankDeposit, DepositStatus } from "@/lib/types";

type Decision = "approve" | "reject";

const doneText: Partial<Record<DepositStatus, [string, string]>> = {
  credited: ["Credited · logged", "text-success"],
  rejected: ["Rejected · logged", "text-danger"],
};

/**
 * Bank transfers members say they made. The reviewer finds the credit on the bank statement (amount, reference, sender),
 * then credits the Funding wallet (NGN value) or rejects. Requires deposits.review; every decision is audited.
 */
export function BankDepositsTable({ rows, threshold }: { rows: AdminBankDeposit[]; threshold: number }) {
  const [shown] = useState(rows);
  const [status, setStatus] = useState<Record<string, DepositStatus>>({});
  const [dialog, setDialog] = useState<{ row: AdminBankDeposit; decision: Decision } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const display = [...shown, ...rows.filter((r) => !shown.some((s) => s.id === r.id))].map((r) => {
    const fresh = rows.find((x) => x.id === r.id) ?? r;
    return { ...fresh, status: status[r.id] ?? fresh.status };
  });
  const money = (n: number, c: string) => formatMoney(n, c as CurrencyCode);

  function open(row: AdminBankDeposit, decision: Decision) {
    setError(null);
    setDialog({ row, decision });
    dialogRef.current?.showModal();
  }
  function close() {
    dialogRef.current?.close();
    setDialog(null);
  }

  // Plain async handler (not a transition) so a pending page refresh can't block the next decision.
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      const res = await decideBankDeposit(form);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setStatus((s) => ({ ...s, [String(form.get("id"))]: res.status }));
      close();
    } catch {
      setError("Couldn’t reach the server. Nothing was changed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="flex flex-col rounded-lg border border-line bg-card" aria-labelledby="bd-title">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-4">
        <h2 id="bd-title" className="m-0 text-base font-bold">
          Bank transfers awaiting confirmation
        </h2>
        <span className="text-xs text-muted">Credits above {formatMoney(threshold)} require a second approver</span>
      </div>

      {display.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-sm text-muted">No bank transfers are waiting for confirmation.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {display.map((r) => {
            const done = doneText[r.status];
            const awaiting = r.status === "awaiting_second_approval";
            const blockedSecond = awaiting && (r.firstApprovedByViewer || status[r.id] === "awaiting_second_approval");
            return (
              <li key={r.id} className="flex flex-col gap-3 border-t border-line-soft px-5 py-4 first:border-t-0 lg:flex-row lg:items-center">
                <div className="flex min-w-0 flex-1 flex-col gap-1 text-[13px]">
                  <span className="font-semibold">
                    {r.user} <span className="font-normal text-muted">· {money(r.amount, r.currency)}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <span>
                      Ref <span className="font-mono text-ink">{r.reference}</span>
                    </span>
                    <span>· {r.createdAt}</span>
                    <StatusBadge tone={r.kycVerified ? "success" : "neutral"}>{r.userKyc}</StatusBadge>
                  </span>
                  <span className="text-xs text-muted">
                    Paid from <strong className="text-ink">{r.senderName}</strong> into {r.bankName} <span className="font-mono">{r.accountNumber}</span>
                  </span>
                  {awaiting && r.proposedCredit != null && (
                    <span className="text-xs font-semibold text-blue dark:text-series-actual">
                      1st approval by {r.firstApprover}: credit {formatMoney(r.proposedCredit)}
                    </span>
                  )}
                </div>
                <div className="flex flex-none items-center gap-2">
                  {done ? (
                    <span className={`text-xs font-semibold ${done[1]}`}>{done[0]}</span>
                  ) : blockedSecond ? (
                    <span className="text-xs font-semibold text-blue dark:text-series-actual">1st approval · awaiting 2nd</span>
                  ) : (
                    <>
                      <button type="button" onClick={() => open(r, "approve")} className="h-[30px] rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800">
                        Confirm &amp; credit
                      </button>
                      <button
                        type="button"
                        onClick={() => open(r, "reject")}
                        className="h-[30px] rounded-md border border-line bg-card px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <dialog
        ref={dialogRef}
        onClose={() => setDialog(null)}
        className="m-auto w-[min(520px,calc(100vw-32px))] rounded-lg border border-line bg-card p-0 text-ink shadow-float backdrop:bg-black/50"
      >
        {dialog && (
          <form onSubmit={submit} className="flex flex-col gap-4 p-6">
            <input type="hidden" name="id" value={dialog.row.id} />
            <input type="hidden" name="decision" value={dialog.decision} />
            <div className="flex flex-col gap-1.5">
              <h3 className="m-0 text-lg font-bold">
                {dialog.decision === "approve" ? "Confirm & credit" : "Reject"} · {dialog.row.user}
              </h3>
              <p className="m-0 text-sm text-body">
                Member says they paid <strong>{money(dialog.row.amount, dialog.row.currency)}</strong>.
              </p>
              {dialog.decision === "approve" && (
                <ol className="m-0 flex list-decimal flex-col gap-1 rounded-md bg-field py-2.5 pl-8 pr-3 text-xs leading-relaxed text-body">
                  <li>
                    Find the credit in your bank statement for <span className="font-mono text-ink">{dialog.row.bankName} {dialog.row.accountNumber}</span>.
                  </li>
                  <li>
                    Match the <strong>amount</strong>, the <strong>sender</strong> ({dialog.row.senderName}) and the <strong>reference</strong> (
                    <span className="font-mono text-ink">{dialog.row.reference}</span>, or narration <span className="font-mono text-ink">{dialog.row.memo}</span>).
                  </li>
                  <li>Only credit what actually arrived. If a different amount arrived, enter that amount below.</li>
                </ol>
              )}
              {dialog.decision === "approve" && dialog.row.status === "awaiting_second_approval" && (
                <p className="m-0 rounded-md bg-orange-tint px-3 py-2 text-xs text-warning">
                  Second approval. First approval by {dialog.row.firstApprover} credited {formatMoney(dialog.row.proposedCredit ?? 0)}. Your amount must match.
                </p>
              )}
            </div>
            {dialog.decision === "approve" && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold">
                Amount to credit (NGN){dialog.row.currency !== "NGN" ? ` — value of ${dialog.row.currency} ${dialog.row.amount} at today’s rate` : ""}
                <input
                  name="credit"
                  inputMode="decimal"
                  required
                  defaultValue={dialog.row.proposedCredit ?? (dialog.row.currency === "NGN" ? dialog.row.amount : "")}
                  className="h-11 rounded-xl border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none"
                />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Reason / evidence (stored in the audit log)
              <textarea
                name="reason"
                required
                minLength={5}
                maxLength={500}
                rows={3}
                autoFocus
                className="rounded-xl border border-line bg-field px-3 py-2 text-sm font-normal text-ink focus:border-orange focus:outline-none"
                placeholder={dialog.decision === "approve" ? "e.g. Statement line 14 Oct, NIP session ref matches" : "e.g. no matching credit on the statement"}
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
                {pending ? "Saving…" : dialog.decision === "approve" ? "Confirm credit" : "Confirm rejection"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
