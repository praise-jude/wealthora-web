"use client";

import { useState } from "react";

type Unit = { code: string; label: string; ngn: number };
const input = "h-12 w-full rounded-lg border border-line bg-field px-3 text-base text-ink focus:border-orange focus:outline-none";
const money = (n: number, dp = 2) => n.toLocaleString("en-US", { minimumFractionDigits: n >= 1000 ? 0 : dp, maximumFractionDigits: n >= 1000 ? 0 : dp });

/** Convert between naira and any listed currency, coin or gold, at the rates shown on the page. */
export function NairaConverter({ units }: { units: Unit[] }) {
  const [code, setCode] = useState(units[0]?.code ?? "");
  const [amount, setAmount] = useState("100");
  const [toNaira, setToNaira] = useState(true);
  const u = units.find((x) => x.code === code);
  const n = Number(amount.replace(/,/g, "")) || 0;
  const out = !u ? 0 : toNaira ? n * u.ngn : n / u.ngn;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <h2 className="m-0 text-lg font-extrabold">Naira converter</h2>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Amount
          <input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount to convert" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {toNaira ? "From" : "To"}
          <select className={input} value={code} onChange={(e) => setCode(e.target.value)}>
            {units.map((x) => (
              <option key={x.code} value={x.code}>
                {x.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setToNaira((v) => !v)} className="h-12 self-end rounded-lg border border-line px-4 text-sm font-bold hover:border-orange hover:text-orange">
          ⇄ Swap
        </button>
      </div>
      <p className="m-0 text-2xl font-extrabold tabular-nums" aria-live="polite">
        {toNaira ? `${money(n)} ${u?.code ?? ""} = ₦${money(out)}` : `₦${money(n)} = ${money(out, out < 1 ? 8 : 2)} ${u?.code ?? ""}`}
      </p>
      <p className="m-0 text-xs text-muted">Indicative market rates for information only. Banks, bureaux and exchanges add their own spread.</p>
    </div>
  );
}
