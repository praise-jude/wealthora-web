"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setBillsAccessAction, setMessagingAccessAction } from "@/app/actions/developer";
import type { ApiCustomer } from "@/server/apiplatform";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;

/** API customers: plan, usage, and bills (reseller) approval with limits. */
export function DeveloperAdmin({ customers, now }: { customers: ApiCustomer[]; now: number }) {
  const router = useRouter();
  const [lim, setLim] = useState<Record<string, { max: string; daily: string }>>({});
  const [sms, setSms] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  if (!customers.length) return <p className="m-0 text-sm text-muted">No API customers yet. Members create keys in Dashboard → Developer API.</p>;
  return (
    <div className="flex flex-col gap-2">
      {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {customers.map((c) => {
          const l = lim[c.userId] ?? { max: String(c.billsMax / 100), daily: String(c.billsDaily / 100) };
          const active = Boolean(c.plan && c.paidUntil && Date.parse(c.paidUntil) > now);
          return (
            <li key={c.userId} className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{c.name}</strong> <span className="text-muted">· {c.email}</span>
                  {c.company && <span className="text-muted"> · {c.company}</span>}
                </span>
                <span className="text-xs text-muted">
                  {active ? `Tips plan: ${c.plan}` : "No tips plan"}{c.subs.length ? ` · plans: ${c.subs.join(", ")}` : ""} · {c.keys} key{c.keys === 1 ? "" : "s"} · {c.callsToday.toLocaleString("en-US")} calls today · {c.calls30.toLocaleString("en-US")} in 30 days
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.bills ? "bg-success-tint text-success" : c.company ? "bg-orange-tint text-orange" : "bg-field text-muted"}`}>
                  {c.bills ? `Bills: on (${naira(c.billsMax)} / ${naira(c.billsDaily)} a day)` : c.company ? "Bills: requested" : "Bills: off"}
                </span>
                <label className="flex items-center gap-1 text-xs">
                  Per payment ₦
                  <input value={l.max} onChange={(e) => setLim((x) => ({ ...x, [c.userId]: { ...l, max: e.target.value } }))} inputMode="numeric" className="h-8 w-24 rounded border border-line bg-field px-2" />
                </label>
                <label className="flex items-center gap-1 text-xs">
                  Daily ₦
                  <input value={l.daily} onChange={(e) => setLim((x) => ({ ...x, [c.userId]: { ...l, daily: e.target.value } }))} inputMode="numeric" className="h-8 w-28 rounded border border-line bg-field px-2" />
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(async () => {
                      const r = await setBillsAccessAction(c.userId, true, Number(l.max), Number(l.daily));
                      setMsg(r.ok ? { success: r.message } : { error: r.error });
                      router.refresh();
                    })
                  }
                  className="h-8 rounded-md bg-success px-3 text-xs font-bold text-white"
                >
                  {c.bills ? "Save limits" : "Approve bills"}
                </button>
                {c.bills && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        const r = await setBillsAccessAction(c.userId, false, 0, 0);
                        setMsg(r.ok ? { success: r.message } : { error: r.error });
                        router.refresh();
                      })
                    }
                    className="h-8 rounded-md border border-danger px-3 text-xs font-bold text-danger"
                  >
                    Switch off
                  </button>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.messaging ? "bg-success-tint text-success" : "bg-field text-muted"}`}>
                  {c.messaging ? `SMS: on (${c.smsDaily.toLocaleString("en-US")} pages a day)` : "SMS: off"}
                </span>
                <label className="flex items-center gap-1 text-xs">
                  Pages a day
                  <input value={sms[c.userId] ?? String(c.smsDaily)} onChange={(e) => setSms((x) => ({ ...x, [c.userId]: e.target.value }))} inputMode="numeric" className="h-8 w-24 rounded border border-line bg-field px-2" />
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(async () => {
                      const r = await setMessagingAccessAction(c.userId, true, Number(sms[c.userId] ?? c.smsDaily));
                      setMsg(r.ok ? { success: r.message } : { error: r.error });
                      router.refresh();
                    })
                  }
                  className="h-8 rounded-md bg-success px-3 text-xs font-bold text-white"
                >
                  {c.messaging ? "Save SMS limit" : "Approve SMS"}
                </button>
                {c.messaging && (
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      run(async () => {
                        const r = await setMessagingAccessAction(c.userId, false, 0);
                        setMsg(r.ok ? { success: r.message } : { error: r.error });
                        router.refresh();
                      })
                    }
                    className="h-8 rounded-md border border-danger px-3 text-xs font-bold text-danger"
                  >
                    SMS off
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
