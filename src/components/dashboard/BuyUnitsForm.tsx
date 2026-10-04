"use client";

import { useEffect, useMemo, useState } from "react";
import { formatAny } from "@/lib/countries";
import { useRouter } from "next/navigation";
import { buyUnits, type InvestState } from "@/app/actions/invest";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Pick a number of units, see the cost in your own wallet currency, confirm the risks, buy. The server re-checks everything. */
export function BuyUnitsForm({
  slug, currency, unitPrice, minimum, unitsLeft, rate, balance, targetPct, periodMonths, local,
}: { local: { code: string; perUnit: number } | null; targetPct: number; periodMonths: number; slug: string; currency: CurrencyCode; unitPrice: number; minimum: number; unitsLeft: number; rate: number; balance: number }) {
  const [state, onSubmit, pending] = useFormAction<InvestState>(buyUnits.bind(null, slug));
  const router = useRouter();
  const minUnits = Math.max(1, Math.ceil(minimum / unitPrice));
  const [units, setUnits] = useState(String(minUnits));
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const n = Number(units.replace(/,/g, ""));
  const valid = Number.isInteger(n) && n >= 1;
  const cost = useMemo(() => (valid ? n * unitPrice : 0), [n, unitPrice, valid]);
  const costNgn = cost * rate;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" id="buy">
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
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        Units to buy
        <input name="units" inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} className={input} required />
        <span className="text-xs font-normal text-muted">
          {formatMoney(unitPrice, currency)} per unit · minimum {minUnits.toLocaleString("en-US")} unit{minUnits > 1 ? "s" : ""} · {unitsLeft.toLocaleString("en-US")} left
        </span>
      </label>
      <dl className="m-0 grid grid-cols-2 gap-3 rounded-lg bg-field p-4 text-sm">
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted">Cost</dt>
          <dd className="m-0 font-extrabold" data-testid="cost">
            {valid ? formatMoney(cost, currency) : "—"}
            {valid && local && <span className="block text-[11px] font-normal text-muted" data-testid="cost-local">≈ {formatAny(cost * local.perUnit, local.code)}</span>}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-xs text-muted">Taken from your Funding wallet</dt>
          <dd className="m-0 font-extrabold" data-testid="cost-ngn">{valid ? formatMoney(costNgn) : "—"}</dd>
        </div>
        <div className="col-span-2 flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span className="text-xs text-muted">Target return</span>
          <span className="font-extrabold" data-testid="target-pct">{targetPct}% a year · {periodMonths} months</span>
        </div>
        <div className="col-span-2 text-xs text-muted">
          Available now: {formatMoney(balance)}
          {currency !== "NGN" && ` · priced at ₦${rate.toLocaleString("en-US")} per ${currency}, saved on your purchase`}
        </div>
      </dl>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="ack" className="mt-1 size-4 accent-orange" />
        <span>I understand that investing carries risk and I may lose some or all of the money I invest.</span>
      </label>
      <button type="submit" disabled={pending || !valid} className="h-11 w-fit rounded-lg bg-orange px-7 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Processing…" : "Invest now"}
      </button>
    </form>
  );
}
