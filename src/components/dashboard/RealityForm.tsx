"use client";

import { useState, useTransition } from "react";
import { setRealityAction } from "@/app/actions/rg";

/** Choose how often the reality check pops up. */
export function RealityForm({ minutes }: { minutes: number }) {
  const [value, setValue] = useState(minutes);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Reality check every">
        {[15, 30, 60, 0].map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={value === m}
            disabled={pending}
            onClick={() =>
              run(async () => {
                const r = await setRealityAction(m);
                if (r?.success) setValue(m);
                setMsg(r?.success ?? r?.error ?? null);
              })
            }
            className={`h-10 rounded-lg px-4 text-sm font-bold ${value === m ? "bg-orange text-white" : "bg-field hover:bg-orange-tint"}`}
          >
            {m ? `${m} min` : "Off"}
          </button>
        ))}
      </div>
      {msg && <p role="status" className="m-0 text-xs text-muted">{msg}</p>}
    </div>
  );
}
