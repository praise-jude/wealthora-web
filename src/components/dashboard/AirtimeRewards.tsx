"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaMobileScreen } from "react-icons/fa6";
import { claimAirtimeAction } from "@/app/actions/airtime";
import type { AirtimeReward } from "@/server/airtime";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const input = "h-10 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Airtime the member has won: pick a network and number to claim each one. */
export function AirtimeRewards({ rewards, networks, phone }: { rewards: AirtimeReward[]; networks: { id: string; name: string }[]; phone: string }) {
  const router = useRouter();
  const [net, setNet] = useState<Record<string, string>>({});
  const [tel, setTel] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ id: string; error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();

  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {rewards.map((r) => (
        <li key={r.id} className="flex flex-col gap-2 rounded-lg bg-field p-3 text-sm">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <strong className="flex items-center gap-2">
              <FaMobileScreen aria-hidden className="text-orange" /> {naira(r.amount)} airtime
            </strong>
            <span className="text-xs text-muted">{r.status === "sent" ? `Sent to ${r.phone}` : r.status === "sending" ? "Sending…" : r.reason}</span>
          </span>
          {r.status === "available" && (
            <div className="flex flex-wrap gap-2">
              <select aria-label="Network" value={net[r.id] ?? ""} onChange={(e) => setNet((x) => ({ ...x, [r.id]: e.target.value }))} className={input}>
                <option value="">Network…</option>
                {networks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </select>
              <input
                aria-label="Phone number"
                inputMode="numeric"
                placeholder="08031234567"
                value={tel[r.id] ?? phone}
                onChange={(e) => setTel((x) => ({ ...x, [r.id]: e.target.value }))}
                className={`${input} min-w-0 flex-1`}
              />
              <button
                type="button"
                disabled={pending || !net[r.id]}
                onClick={() =>
                  run(async () => {
                    const res = await claimAirtimeAction(r.id, net[r.id]!, tel[r.id] ?? phone);
                    setMsg(res.ok ? { id: r.id, success: res.message } : { id: r.id, error: res.error });
                    router.refresh();
                  })
                }
                className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60"
              >
                Claim
              </button>
            </div>
          )}
          {r.note && r.status === "available" && <span className="text-xs text-danger">Last try: {r.note}</span>}
          {msg?.id === r.id && (msg.error ? <span className="text-xs text-danger">{msg.error}</span> : <span className="text-xs text-success">{msg.success}</span>)}
        </li>
      ))}
    </ul>
  );
}
