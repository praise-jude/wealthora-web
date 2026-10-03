"use client";

import { useRef, useState, type FormEvent } from "react";
import { FaArrowUpRightFromSquare } from "react-icons/fa6";
import { decideCryptoDeposit } from "@/app/actions/deposits";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { useRates } from "@/lib/useRates";
import type { AdminCryptoDeposit, DepositStatus } from "@/lib/types";

type Decision = "approve" | "reject";

const doneText: Partial<Record<DepositStatus, [string, string]>> = {
  credited: ["Credited · logged", "text-success"],
  rejected: ["Rejected · logged", "text-danger"],
};
const tone: Record<DepositStatus, Tone> = { pending_review: "warning", awaiting_second_approval: "info", credited: "success", rejected: "danger" };

/**
 * Crypto deposits awaiting verification. The reviewer checks the transaction on the block explorer, then credits the
 * customer's Funding wallet (NGN value they enter) or rejects. Requires deposits.review; every decision is audited.
 */
export function CryptoDepositsTable({ rows, threshold, twoApprovers, canDecide }: { rows: AdminCryptoDeposit[]; threshold: number; twoApprovers: boolean; canDecide: boolean }) {
  const [shown] = useState(rows);
  const [status, setStatus] = useState<Record<string, DepositStatus>>({});
  const [dialog, setDialog] = useState<{ row: AdminCryptoDeposit; decision: Decision } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const display = [...shown, ...rows.filter((r) => !shown.some((s) => s.id === r.id))].map((r) => {
    const fresh = rows.find((x) => x.id === r.id) ?? r;
    return { ...fresh, status: status[r.id] ?? fresh.status };
  });

  function open(row: AdminCryptoDeposit, decision: Decision) {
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
      const res = await decideCryptoDeposit(form);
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
    <section className="flex flex-col rounded-lg border border-line bg-card" aria-labelledby="cd-title">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-4">
        <h2 id="cd-title" className="m-0 text-base font-bold">
          Crypto deposits awaiting verification
        </h2>
        <span className="text-xs text-muted">{twoApprovers ? `Credits above ${formatMoney(threshold)} require a second approver` : "One approver can verify and credit"}</span>
      </div>

      {display.length === 0 ? (
        <p className="m-0 px-5 py-8 text-center text-sm text-muted">No crypto deposits are waiting for review.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {display.map((r) => {
            const done = doneText[r.status];
            const awaiting = r.status === "awaiting_second_approval";
            const blockedSecond = twoApprovers && awaiting && (r.firstApprovedByViewer || status[r.id] === "awaiting_second_approval");
            return (
              <li key={r.id} className="flex flex-col gap-3 border-t border-line-soft px-5 py-4 first:border-t-0 lg:flex-row lg:items-center">
                <div className="flex min-w-0 flex-1 flex-col gap-1 text-[13px]">
                  <span className="font-semibold">
                    {r.user} <span className="font-normal text-muted">· {r.amountText} {r.assetLabel}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                    <a href={r.explorerUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-mono">
                      {r.txHash.slice(0, 14)}…{r.txHash.slice(-8)}
                      <FaArrowUpRightFromSquare className="text-[10px]" aria-hidden />
                    </a>
                    <span>· {r.createdAt}</span>
                    <StatusBadge tone={r.kycVerified ? "success" : "warning"}>{r.userKyc}</StatusBadge>
                  </span>
                  <span className="break-all text-xs text-muted">
                    Sent from <span className="font-mono text-ink">{r.fromAddress}</span>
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
                  ) : !canDecide ? (
                    <StatusBadge tone={tone[r.status]}>Under review</StatusBadge>
                  ) : (
                    <>
                      <button type="button" onClick={() => open(r, "approve")} className="h-[30px] rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800">
                        Review &amp; credit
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
                {dialog.decision === "approve" ? "Verify & credit" : "Reject"} · {dialog.row.user}
              </h3>
              <p className="m-0 text-sm text-body">
                Customer says they sent <strong>{dialog.row.amountText} {dialog.row.assetLabel}</strong>.
              </p>
              {dialog.decision === "approve" && (
                <ol className="m-0 flex list-decimal flex-col gap-1 rounded-md bg-field py-2.5 pl-8 pr-3 text-xs leading-relaxed text-body">
                  <li>
                    Open the transaction on the explorer:{" "}
                    <a href={dialog.row.explorerUrl} target="_blank" rel="noopener noreferrer" className="font-semibold">
                      view transaction ↗
                    </a>
                  </li>
                  <li>
                    Confirm it is <strong>confirmed/successful</strong> and was paid <strong>to our wallet</strong>:
                    <span className="block break-all font-mono text-ink">{dialog.row.ownAddress}</span>
                  </li>
                  <li>
                    Confirm the amount matches and it came <strong>from</strong>:
                    <span className="block break-all font-mono text-ink">{dialog.row.fromAddress}</span>
                  </li>
                  {dialog.row.assetLabel.startsWith("USDT") && (
                    <li>
                      Check the transfer comment is <span className="font-mono text-ink">{dialog.row.memo}</span> if the customer added it.
                    </li>
                  )}
                </ol>
              )}
              {dialog.decision === "approve" && !dialog.row.kycVerified && (
                <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">This customer isn’t KYC-verified, so the credit will be refused. Verify their identity first.</p>
              )}
              {dialog.decision === "approve" && dialog.row.status === "awaiting_second_approval" && (
                <p className="m-0 rounded-md bg-orange-tint px-3 py-2 text-xs text-warning">
                  Second approval. First approval by {dialog.row.firstApprover} credited {formatMoney(dialog.row.proposedCredit ?? 0)}. Your amount must match.
                </p>
              )}
            </div>
            {dialog.decision === "approve" && (
              <CreditAmount key={dialog.row.id} amountText={dialog.row.amountText} assetLabel={dialog.row.assetLabel} proposed={dialog.row.proposedCredit} />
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
                placeholder={dialog.decision === "approve" ? "e.g. 3 confirmations, paid to company wallet, rate ₦… per coin" : "e.g. transaction not found / wrong network"}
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

const field = "h-11 rounded-xl border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none";

/** Coins to naira: enter today's rate and the credit fills in, or type the naira amount directly. The naira field is what gets credited. */
function CreditAmount({ amountText, assetLabel, proposed }: { amountText: string; assetLabel: string; proposed: number | null }) {
  const coins = Number(String(amountText).replace(/,/g, ""));
  const coin = assetLabel.split(" ")[0] ?? "coin";
  const { rates } = useRates();
  const [rate, setRate] = useState("");
  const [credit, setCredit] = useState(proposed ? String(proposed) : "");
  // Pi has no open-market price: never borrow another coin's rate for it.
  const live = rates && (coin === "BTC" || coin === "ETH" || coin === "USDT") ? rates[coin] : null;
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Today&apos;s rate (₦ for 1 {coin})
        {live ? (
          <button type="button" className="w-fit text-xs font-semibold text-orange" onClick={() => { setRate(String(Math.round(live))); if (Number.isFinite(coins) && coins > 0) setCredit(String(Math.round(coins * live))); }}>
            Use live rate: {formatMoney(live)}
          </button>
        ) : null}
        <input
          inputMode="decimal"
          value={rate}
          onChange={(e) => {
            setRate(e.target.value);
            const r = Number(e.target.value.replace(/,/g, ""));
            if (Number.isFinite(coins) && coins > 0 && r > 0) setCredit(String(Math.round(coins * r)));
          }}
          className={field}
          placeholder="e.g. 98000000"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Naira to credit (value of {amountText} {coin})
        <input name="credit" inputMode="decimal" required value={credit} onChange={(e) => setCredit(e.target.value)} className={field} placeholder="500000" />
        <span className="text-xs font-normal text-muted">The member is credited this many naira, not {amountText}. {Number(credit) > 0 ? `= ${formatMoney(Number(credit.replace(/,/g, "")))}` : ""}</span>
      </label>
    </div>
  );
}
