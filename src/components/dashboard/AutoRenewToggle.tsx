"use client";

import { useState, useTransition } from "react";
import { setAutoRenewAction } from "@/app/actions/tipspro";

/** The member's own switch for AI Tips Pro auto-renewal. Off unless they turn it on. */
export function AutoRenewToggle({ on, price }: { on: boolean; price: string }) {
  const [value, setValue] = useState(on);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const flip = () =>
    run(async () => {
      const r = await setAutoRenewAction(!value);
      if (r.ok) setValue(!value);
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
    });
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
        <input type="checkbox" role="switch" checked={value} disabled={pending} onChange={flip} className="h-5 w-5 accent-orange" />
        Renew automatically ({price} from my Funding wallet each time)
      </label>
      {msg && <span role="status" className={`text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
    </div>
  );
}
