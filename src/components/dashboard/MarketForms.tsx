"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { buyListing, cancelListing, createListing, type MarketState } from "@/app/actions/market";
import { formatMoney } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

function Notice({ state }: { state: MarketState }) {
  return (
    <>
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
    </>
  );
}

/** Buy some or all of the units in a listing. The server checks everything again. */
export function BuyListingForm({ id, unitsLeft, unitPrice, feeNote }: { id: string; unitsLeft: number; unitPrice: number; feeNote?: string }) {
  const [state, onSubmit, pending] = useFormAction<MarketState>(buyListing.bind(null, id));
  const router = useRouter();
  const [units, setUnits] = useState(String(unitsLeft));
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const n = Number(units.replace(/,/g, ""));
  const ok = Number.isInteger(n) && n >= 1 && n <= unitsLeft;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" data-testid={`buy-${id}`}>
      <Notice state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Units to buy
          <input name="units" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} className={`${input} w-32`} aria-label="Units to buy" />
        </label>
        <div className="flex flex-col text-sm">
          <span className="text-xs text-muted">You pay</span>
          <span className="font-extrabold" data-testid="buy-total">{ok ? formatMoney(n * unitPrice) : "—"}</span>
        </div>
      </div>
      <label className="flex items-start gap-3 text-xs">
        <input type="checkbox" name="ack" className="mt-0.5 size-4 accent-orange" />
        <span>I want to buy these units at this price. {feeNote}</span>
      </label>
      <button type="submit" disabled={pending || !ok} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Buying…" : "Buy now"}
      </button>
    </form>
  );
}

/** Offer units you hold. */
export function SellUnitsForm({ investmentId, free, unitValue, bandPct, feePct }: { investmentId: string; free: number; unitValue: number; bandPct: number; feePct: number }) {
  const [state, onSubmit, pending] = useFormAction<MarketState>(createListing.bind(null, investmentId));
  const router = useRouter();
  const [price, setPrice] = useState(String(Math.round(unitValue)));
  const [units, setUnits] = useState(String(free));
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const p = Number(price.replace(/[,₦\s]/g, ""));
  const n = Number(units.replace(/,/g, ""));
  const total = Number.isFinite(p) && Number.isInteger(n) && n > 0 ? p * n : 0;
  const fee = (total * feePct) / 100;
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Notice state={state} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Units to sell (up to {free.toLocaleString("en-US")})
          <input name="units" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} className={input} aria-label="Units to sell" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Your price per unit (₦)
          <input name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={input} aria-label="Price per unit" />
          <span className="font-normal text-muted">
            Current value {formatMoney(unitValue)} · allowed {formatMoney(unitValue * (1 - bandPct / 100))} to {formatMoney(unitValue * (1 + bandPct / 100))}
          </span>
        </label>
      </div>
      {total > 0 && (
        <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm" data-testid="sell-summary">
          If all sell, buyers pay <strong>{formatMoney(total)}</strong>
          {feePct > 0 ? (
            <>
              . After the {feePct}% fee ({formatMoney(fee)}), you receive <strong>{formatMoney(total - fee)}</strong>.
            </>
          ) : (
            <>, and you receive all of it.</>
          )}
        </p>
      )}
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="ack" className="mt-1 size-4 accent-orange" />
        <span>I understand my units are reserved while they are listed, the sale pays into my Funding wallet when a member buys, and I can take the listing down at any time before then.</span>
      </label>
      <button type="submit" disabled={pending} className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Listing…" : "List my units"}
      </button>
    </form>
  );
}

export function CancelListingButton({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        className="h-8 rounded-md border border-line px-3 text-xs font-semibold hover:border-danger hover:text-danger disabled:opacity-60"
        onClick={async () => {
          setBusy(true);
          const r = await cancelListing(id);
          setBusy(false);
          if (r?.error) setError(r.error);
          else router.refresh();
        }}
      >
        {busy ? "Removing…" : "Take down"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
