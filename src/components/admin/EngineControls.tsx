"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveEngineModes } from "@/app/actions/engine";

/** Admin switches for the prediction engine: value picks and the model's share (Auto = decided by the live record). */
export function EngineControls({ value, weight }: { value: string; weight: string }) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [w, setW] = useState(weight);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const sel = "h-10 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Value picks (shown on match pages and in the API)
          <select value={v} onChange={(e) => setV(e.target.value)} className={sel}>
            <option value="auto">Auto: only when the live record shows they pay</option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Our model&apos;s share of the published chances
          <select value={w} onChange={(e) => setW(e.target.value)} className={sel}>
            <option value="auto">Auto: decided by the live record</option>
            <option value="0">0% (bookmakers only)</option>
            <option value="10">10%</option>
            <option value="20">20%</option>
            <option value="30">30%</option>
            <option value="40">40%</option>
          </select>
        </label>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await saveEngineModes(v, w);
              setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
              router.refresh();
            })
          }
          className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
        >
          Save
        </button>
      </div>
      {msg && <p className={`m-0 text-xs font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
      <p className="m-0 text-xs text-muted">
        Tested on 3,353 past matches, the model alone was less accurate than the bookmakers and its value picks lost money, so Auto keeps both off until the live record
        proves otherwise. You can switch them on yourself; members and API customers then see value picks labelled as model picks, never as sure bets.
      </p>
    </div>
  );
}
