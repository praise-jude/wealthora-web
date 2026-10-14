"use client";

import { useState, useTransition } from "react";
import { findWalletAction } from "@/app/actions/adjust";
import { AdjustBalance } from "@/components/admin/AdjustBalance";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Admin → Wallets: "Adjust a wallet" button → find the member by email → add or take money with a reason. */
export function AdjustWalletBox({ initialEmail }: { initialEmail?: string }) {
  const [open, setOpen] = useState(Boolean(initialEmail));
  const [email, setEmail] = useState(initialEmail ?? "");
  const [found, setFound] = useState<{ id: string; name: string; balance: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const find = (e: string) =>
    run(async () => {
      const r = await findWalletAction(e);
      if (r.ok) {
        setFound(r);
        setErr(null);
      } else {
        setFound(null);
        setErr(r.error);
      }
    });
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="h-11 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white">
        ⚖️ Adjust a wallet
      </button>
    );
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-orange p-4">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-sm">Adjust a Funding wallet</strong>
        <button type="button" onClick={() => { setOpen(false); setFound(null); }} className="text-xs text-muted">
          Close
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" placeholder="Member's email" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        <button type="button" disabled={pending} onClick={() => find(email)} className="h-10 rounded-lg border border-orange px-4 text-sm font-bold text-orange disabled:opacity-60">
          Find
        </button>
      </div>
      {err && <p role="alert" className="m-0 text-xs text-danger">{err}</p>}
      {found && (
        <>
          <p className="m-0 text-sm">
            <strong>{found.name}</strong> · Funding wallet {naira(found.balance)}
          </p>
          <AdjustBalance userId={found.id} balance={naira(found.balance)} onDone={() => find(email)} />
        </>
      )}
    </div>
  );
}
