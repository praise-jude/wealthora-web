"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buyProAction } from "@/app/actions/tipspro";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;

export function TipsProPanel({ prices, balance, isPro }: { prices: { week: number; month: number; quarter: number }; balance: number; isPro: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const buy = (plan: "week" | "month" | "quarter") =>
    run(async () => {
      const r = await buyProAction(plan);
      setMsg(r.ok ? { success: r.message } : { error: r.error });
      router.refresh();
    });
  const plans = (
    [
      ["week", "7 days", prices.week],
      ["month", "30 days", prices.month],
      ["quarter", "3 months (90 days)", prices.quarter],
    ] as const
  ).filter(([, , p]) => p > 0);

  return (
    <div className="flex flex-col gap-3">
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      {plans.length === 0 ? (
        <p className="m-0 text-sm text-muted">Pro isn&apos;t on sale right now.</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
          {plans.map(([key, name, price]) => (
            <div key={key} className={`flex flex-col gap-2 rounded-xl border bg-card p-4 ${key === "month" ? "border-orange" : "border-line"}`}>
              <span className="text-sm font-bold text-muted">{name}</span>
              <span className="text-3xl font-extrabold">{naira(price)}</span>
              {key === "month" && prices.week > 0 && price < (prices.week * 30) / 7 && (
                <span className="text-xs font-bold text-success">Save {naira(Math.floor(((prices.week * 30) / 7 - price) / 100) * 100)} on weekly</span>
              )}
              {key === "quarter" && prices.month > 0 && price < prices.month * 3 && (
                <span className="text-xs font-bold text-success">Save {naira(Math.floor((prices.month * 3 - price) / 100) * 100)} on 3 monthly plans</span>
              )}
              <button type="button" disabled={pending} onClick={() => buy(key)} className="mt-1 h-11 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
                {isPro ? `Add ${name}` : `Get Pro for ${name}`}
              </button>
            </div>
          ))}
        </div>
      )}
      <p className="m-0 text-xs text-muted">
        Paid from your wallet (balance {naira(balance)}). Pro doesn&apos;t renew by itself: buy again when it ends, or before to add the days on. Tips are predictions, not
        guarantees.
      </p>
    </div>
  );
}
