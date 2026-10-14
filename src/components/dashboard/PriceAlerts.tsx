"use client";

import { useTransition } from "react";
import { addAlertAction, removeAlertAction, type AlertState } from "@/app/actions/markets";
import { useFormAction } from "@/lib/useFormAction";

type Alert = { id: string; label: string; direction: string; target: number; status: string; when: string; priceAt: number | null };
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const naira = (n: number) => `₦${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`;

/** Set "tell me when X goes above/below ₦Y" alerts, and see or remove them. */
export function PriceAlerts({ assets, prices, alerts }: { assets: { key: string; label: string }[]; prices: Record<string, number>; alerts: Alert[] }) {
  const [state, onSubmit, pending] = useFormAction<AlertState>(addAlertAction);
  const [removing, run] = useTransition();
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <form onSubmit={onSubmit} className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">New price alert</h2>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Watch
          <select name="asset" className={input} defaultValue={assets[0]?.key}>
            {assets.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
                {prices[a.key] ? ` · now ${naira(prices[a.key]!)}` : ""}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-xs font-semibold">
            When it goes
            <select name="direction" className={input} defaultValue="above">
              <option value="above">above</option>
              <option value="below">below</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Price (₦)
            <input name="target" required inputMode="decimal" placeholder="1,600" className={input} />
          </label>
        </div>
        {state?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
        {state?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
        <button type="submit" disabled={pending} className="h-11 rounded-lg bg-orange font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Saving…" : "Set alert"}
        </button>
        <p className="m-0 text-xs text-muted">Prices are checked about every 10 minutes. The alert comes in your notifications, and by push, email, SMS or WhatsApp if you turned those on in Settings → Alerts.</p>
      </form>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">Your alerts</h2>
        {alerts.length === 0 ? (
          <p className="m-0 text-sm text-muted">No alerts yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                <span className="flex min-w-0 flex-col">
                  <strong className="truncate">{a.label}</strong>
                  <span className="text-xs text-muted">
                    {a.direction} {naira(a.target)} · {a.status === "triggered" ? `reached${a.priceAt ? ` at ${naira(a.priceAt)}` : ""} ${a.when}` : `set ${a.when}`}
                  </span>
                </span>
                {a.status === "active" ? (
                  <button type="button" disabled={removing} onClick={() => run(() => removeAlertAction(a.id))} className="h-8 flex-none rounded-md border border-line px-3 text-xs font-bold hover:border-danger hover:text-danger">
                    Remove
                  </button>
                ) : (
                  <span className="flex-none text-xs font-bold text-success">✓ Sent</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
