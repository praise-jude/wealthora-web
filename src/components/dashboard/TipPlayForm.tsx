"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removePlayAction, savePlayAction } from "@/app/actions/tipplays";

/** "I bet this" on one tip: stake and the odds the member got; shows the saved play with Change / Remove. */
export function TipPlayForm({ tipId, odds, played }: { tipId: string; odds: number | null; played: { stake: number; odds: number } | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stake, setStake] = useState(played ? String(played.stake) : "");
  const [price, setPrice] = useState(played ? played.odds.toFixed(2) : odds ? (odds / 100).toFixed(2) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useTransition();

  const save = () =>
    run(async () => {
      const r = await savePlayAction(tipId, Number(stake.replace(/,/g, "")), Number(price));
      if (r.ok) {
        setError(null);
        setOpen(false);
        router.refresh();
      } else setError(r.error);
    });
  const drop = () =>
    run(async () => {
      const r = await removePlayAction(tipId);
      if (!r.ok) setError(r.error);
      router.refresh();
    });

  if (played && !open)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-md bg-success-tint px-2 py-1 font-bold text-success">
          You bet ₦{played.stake.toLocaleString("en-US")} at {played.odds.toFixed(2)}
        </span>
        <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold text-blue">
          Change
        </button>
        <button type="button" disabled={pending} onClick={drop} className="text-sm font-bold text-danger disabled:opacity-60">
          Remove
        </button>
      </div>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="h-9 w-fit rounded-lg border border-line bg-card px-3 text-sm font-bold text-ink hover:border-orange">
        ✓ I bet this
      </button>
    );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Stake (₦)
          <input inputMode="numeric" value={stake} onChange={(e) => setStake(e.target.value)} placeholder="1000" className="h-9 w-28 rounded-md border border-line bg-field px-2 text-sm text-ink" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Odds you got
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="1.65" className="h-9 w-24 rounded-md border border-line bg-field px-2 text-sm text-ink" />
        </label>
        <button type="button" disabled={pending} onClick={save} className="h-9 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          Save
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 px-2 text-sm text-muted">
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="m-0 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
