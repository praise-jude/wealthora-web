"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createTipAction, removeTipAction, type TipState } from "@/app/actions/tips";
import { formatOdds } from "@/lib/betting";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

type Tip = { id: string; title: string; code: string; odds: number; boostOdds: number | null; maxStake: number | null; showing: boolean; legs: { pick: string; match: string }[] };

function Feedback({ state }: { state: TipState }) {
  if (state?.error) return <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>;
  if (state?.success) return <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>;
  return null;
}

/** Feature a slip by its booking code, and take featured picks down. */
export function TipsAdmin({ tips }: { tips: Tip[] }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<TipState>(createTipAction);
  const [removed, setRemoved] = useState<TipState>(undefined);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm leading-relaxed text-body">
        Build the slip on the Sports page, press <strong>Get a code for these picks</strong>, then paste the code here. It shows on the home page and at the top of Sports until
        one of its matches kicks off. Add <strong>boosted odds</strong> to make it a Boosted combo: members bet the whole slip at your price, up to the stake limit
        each. Keep boosts modest; they cost you the difference when the combo wins.
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-3">
        <Feedback state={state} />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
          <label className={label}>
            Title
            <input name="title" required minLength={3} maxLength={80} placeholder="Bet of the day" className={input} autoComplete="off" />
          </label>
          <label className={label}>
            Booking code
            <input name="code" required maxLength={6} placeholder="K7M2QX" className={`${input} font-mono uppercase tracking-widest`} autoComplete="off" />
          </label>
          <label className={label}>
            Short note (optional)
            <input name="note" maxLength={200} placeholder="Home wins across Europe" className={input} autoComplete="off" />
          </label>
          <label className={label}>
            Boosted odds (optional)
            <input name="boost" inputMode="decimal" placeholder="e.g. 6.50" className={input} autoComplete="off" />
          </label>
          <label className={label}>
            Most a member can stake on it (₦)
            <input name="maxStake" inputMode="decimal" placeholder="e.g. 5000" className={input} autoComplete="off" />
          </label>
        </div>
        <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Saving…" : "Feature these picks"}
        </button>
      </form>
      <Feedback state={removed} />
      {tips.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {tips.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-sm">
              <span className="flex min-w-0 flex-col">
                <span className="font-bold">
                  {t.title} <span className="font-mono text-xs text-muted">{t.code}</span>
                </span>
                <span className="text-xs text-muted">
                  {t.showing ? `${t.legs.length} pick${t.legs.length === 1 ? "" : "s"} · odds ${formatOdds(t.odds)}${t.boostOdds ? ` boosted to ${formatOdds(t.boostOdds)} (max ₦${((t.maxStake ?? 0) / 100).toLocaleString("en-US")} each)` : ""} · showing now` : "Not showing: a match has started or closed"}
                </span>
              </span>
              <button
                type="button"
                className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-danger hover:text-danger"
                onClick={async () => {
                  setRemoved(await removeTipAction(t.id));
                  router.refresh();
                }}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
