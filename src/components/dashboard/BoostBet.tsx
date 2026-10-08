"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { placeBoostedAction, type BetState } from "@/app/actions/bets";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Stake and place an admin's boosted combo in one go, at its boosted price. */
export function BoostBet({ tipId, odds, maxStake }: { tipId: string; odds: number; maxStake: number | null }) {
  const router = useRouter();
  const [stake, setStake] = useState("500");
  const [res, setRes] = useState<BetState>(undefined);
  const [pending, run] = useTransition();
  const kobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;

  return (
    <div className="mt-auto flex flex-col gap-2">
      <div className="flex gap-2">
        <input
          value={stake}
          onChange={(e) => setStake(e.target.value)}
          inputMode="decimal"
          aria-label="Stake (₦)"
          className="h-11 w-28 rounded-full border border-line bg-field px-4 text-sm text-ink focus:border-orange focus:outline-none"
        />
        <button
          type="button"
          disabled={pending || kobo <= 0}
          onClick={() =>
            run(async () => {
              const r = await placeBoostedAction(tipId, odds, stake);
              setRes(r);
              if (r?.success) router.refresh();
            })
          }
          className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Placing…" : `Bet · pays ${naira(Math.floor((kobo * odds) / 100))}`}
        </button>
      </div>
      {maxStake ? <span className="text-[11px] text-muted">Up to {naira(maxStake)} per member. Every pick must win.</span> : null}
      {res?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{res.error}</p>}
      {res?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">{res.success}</p>}
    </div>
  );
}
