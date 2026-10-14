"use client";

import { useState, useTransition } from "react";
import { requestBillsAction } from "@/app/actions/developer";

/** Ask to become a reseller (the same business check as Bills API access). */
export function ResellerRequest({ company }: { company: string }) {
  const [name, setName] = useState(company);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(company ? { ok: true, text: `Requested for "${company}". We'll notify you when it's approved.` } : null);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Your business name" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await requestBillsAction(name);
              setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
            })
          }
          className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60"
        >
          {company ? "Update request" : "Request reseller access"}
        </button>
      </div>
      {msg && <p role="status" className={`m-0 text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
