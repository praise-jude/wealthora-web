"use client";

import { useMemo, useState } from "react";
import { formatMoney } from "@/lib/format";

const UNITS = [
  ["day", "per day", 1],
  ["week", "per week", 7],
  ["month", "per month (30 days)", 30],
  ["year", "per year", 365],
] as const;

type Preset = { name: string; yearlyPct: number };

const num = (s: string) => Number(s.replace(/[,\s₦%]/g, ""));

/** A what-if calculator: shows how a percentage builds up over time. Nothing is saved, credited or sent anywhere. */
export function PercentSimulator({ presets }: { presets: Preset[] }) {
  const [amount, setAmount] = useState("100000");
  const [rate, setRate] = useState("1");
  const [unit, setUnit] = useState<(typeof UNITS)[number][0]>("day");
  const [days, setDays] = useState("30");
  const [mode, setMode] = useState<"simple" | "compound">("compound");

  const model = useMemo(() => {
    const a = num(amount);
    const r = num(rate);
    const d = Math.floor(num(days));
    const pd = UNITS.find((u) => u[0] === unit)![2];
    if (!(a > 0) || !Number.isFinite(r) || !(d >= 1) || d > 3650) return null;
    const valueAt = (day: number) => {
      const periods = day / pd;
      return mode === "simple" ? a * (1 + (r / 100) * periods) : a * Math.pow(1 + r / 100, periods);
    };
    const marks = [...new Set([1, 7, 14, 30, 60, 90, 180, 365, 730, 1095, 1825, 3650, d].filter((x) => x <= d))].sort((x, y) => x - y);
    const rows = marks.map((day) => {
      const v = valueAt(day);
      return { day, value: v, gain: v - a, pct: ((v - a) / a) * 100 };
    });
    const yearly = mode === "simple" ? ((r * 365) / pd) : (Math.pow(1 + r / 100, 365 / pd) - 1) * 100;
    const bars = Array.from({ length: 12 }, (_, i) => {
      const day = Math.max(1, Math.round((d * (i + 1)) / 12));
      return { day, value: valueAt(day) };
    });
    return { a, rows, yearly, bars, final: rows[rows.length - 1]! };
  }, [amount, rate, unit, days, mode]);

  const field = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
  const label = "flex flex-col gap-1 text-xs font-semibold";
  const maxBar = model ? Math.max(...model.bars.map((b) => b.value)) : 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
        <label className={label}>
          Amount invested (₦)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={field} aria-label="Amount" />
        </label>
        <label className={label}>
          Percentage
          <input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" className={field} aria-label="Percentage" />
        </label>
        <label className={label}>
          Applied
          <select value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)} className={field} aria-label="Applied">
            {UNITS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          For how many days
          <input value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" className={field} aria-label="Days" />
        </label>
        <label className={label}>
          How it adds up
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} className={field} aria-label="Method">
            <option value="compound">Compound (each gain earns too)</option>
            <option value="simple">Simple (always on the original amount)</option>
          </select>
        </label>
      </div>

      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">Try a listing&apos;s target:</span>
          {presets.map((p) => (
            <button
              key={p.name}
              type="button"
              className="rounded-full border border-line px-3 py-1 font-semibold hover:border-orange hover:text-orange"
              onClick={() => {
                setRate(String(p.yearlyPct));
                setUnit("year");
                setDays("365");
              }}
            >
              {p.name} · {p.yearlyPct}% a year
            </button>
          ))}
        </div>
      )}

      {!model ? (
        <p role="alert" className="m-0 text-sm text-danger">
          Enter an amount above zero, a percentage, and between 1 and 3,650 days.
        </p>
      ) : (
        <>
          <section aria-label="Result" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
            <div className="flex flex-col gap-1 rounded-lg border border-line p-4">
              <span className="text-xs text-muted">After {model.final.day} day{model.final.day === 1 ? "" : "s"}</span>
              <span className="text-xl font-extrabold" data-testid="sim-final">{formatMoney(model.final.value)}</span>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border border-line p-4">
              <span className="text-xs text-muted">Gain</span>
              <span className="text-xl font-extrabold" data-testid="sim-gain">{formatMoney(model.final.gain)}</span>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border border-line p-4">
              <span className="text-xs text-muted">Total change</span>
              <span className="text-xl font-extrabold" data-testid="sim-pct">+{model.final.pct.toFixed(2)}%</span>
            </div>
            <div className="flex flex-col gap-1 rounded-lg border border-line p-4">
              <span className="text-xs text-muted">Same rate over a full year</span>
              <span className="text-xl font-extrabold" data-testid="sim-yearly">{model.yearly > 1e6 ? "more than 1,000,000%" : `${model.yearly.toFixed(2)}%`}</span>
            </div>
          </section>

          <div className="flex h-36 items-end gap-1.5 border-b border-line" role="img" aria-label="Growth over the period">
            {model.bars.map((b) => (
              <div key={b.day} className="flex flex-1 flex-col items-center justify-end gap-1" title={`Day ${b.day}: ${formatMoney(b.value)}`}>
                <div className="w-full rounded-t bg-blue dark:bg-series-actual" style={{ height: `${Math.max(3, (b.value / maxBar) * 100)}%` }} />
              </div>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 font-semibold">Day</th>
                  <th className="py-2 font-semibold">Value</th>
                  <th className="py-2 font-semibold">Gain</th>
                  <th className="py-2 text-right font-semibold">Return</th>
                </tr>
              </thead>
              <tbody>
                {model.rows.map((r) => (
                  <tr key={r.day} className="border-t border-line-soft">
                    <td className="py-2">{r.day}</td>
                    <td className="py-2 font-semibold">{formatMoney(r.value)}</td>
                    <td className="py-2">{formatMoney(r.gain)}</td>
                    <td className="py-2 text-right font-semibold text-success">+{r.pct.toFixed(2)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="m-0 text-xs leading-relaxed text-muted">
        Simulation only: nothing here is saved, credited to anyone or shown to members. It is a calculator for seeing how a percentage builds up. Real investment values change only when you revalue a holding or a property.
      </p>
    </div>
  );
}
