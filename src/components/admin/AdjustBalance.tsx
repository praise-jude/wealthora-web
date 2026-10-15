"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { adjustBalanceAction } from "@/app/actions/adjust";

const input = "h-10 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/**
 * Super admin: take money from, or add money to, this member's Funding wallet, with a reason. The direction is a choice
 * (Remove / Add), never a minus sign, so money can't be added by mistake.
 */
export function AdjustBalance({ userId, balance, onDone }: { userId: string; balance: string; onDone?: () => void }) {
  const router = useRouter();
  const [dir, setDir] = useState<"remove" | "add">("remove");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  // Only digits (and a decimal point): any sign the admin types is ignored; the button decides the direction.
  const clean = amount.replace(/[^\d.]/g, "");
  const naira = Number(clean) ? `₦${Number(clean).toLocaleString("en-US")}` : "";
  return (
    <div className="flex flex-col gap-2 border-t border-line-soft pt-4">
      <strong className="text-sm">Adjust Funding wallet ({balance})</strong>
      <div className="flex gap-2" role="radiogroup" aria-label="Remove or add">
        {(["remove", "add"] as const).map((d) => (
          <button
            key={d}
            type="button"
            role="radio"
            aria-checked={dir === d}
            onClick={() => setDir(d)}
            className={`h-10 flex-1 rounded-lg text-sm font-bold ${dir === d ? (d === "remove" ? "bg-danger text-white" : "bg-success text-white") : "bg-field"}`}
          >
            {d === "remove" ? "➖ Remove money" : "➕ Add money"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" placeholder="Amount ₦, e.g. 100000000" className={`${input} w-44`} aria-label="Amount in naira" />
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Reason, e.g. remove test money" className={`${input} min-w-0 flex-1`} aria-label="Reason" />
      </div>
      <button
        type="button"
        disabled={pending || !Number(clean)}
        onClick={() =>
          confirm(`${dir === "remove" ? "REMOVE" : "ADD"} ${naira} ${dir === "remove" ? "from" : "to"} this wallet?`) &&
          run(async () => {
            const r = await adjustBalanceAction(userId, `${dir === "remove" ? "-" : ""}${clean}`, reason);
            setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
            if (r.ok) {
              setAmount("");
              setReason("");
              onDone?.();
            }
            router.refresh();
          })
        }
        className={`h-11 rounded-lg text-sm font-bold text-white disabled:opacity-50 ${dir === "remove" ? "bg-danger" : "bg-success"}`}
      >
        {naira ? `${dir === "remove" ? "Remove" : "Add"} ${naira}` : dir === "remove" ? "Remove" : "Add"}
      </button>
      {msg && <p role="status" className={`m-0 text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
