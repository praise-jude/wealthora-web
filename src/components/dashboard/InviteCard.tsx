"use client";

import { useEffect, useState } from "react";
import { formatMoney } from "@/lib/format";
import type { DashboardData } from "@/lib/types";

function compact(n: number) {
  return n >= 1000 ? `₦${Math.round(n / 1000)}k` : formatMoney(n);
}

export function InviteCard({ referral }: { referral: DashboardData["referral"] }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(referral.code);
      setCopied(true);
    } catch {
      // Clipboard can be blocked (insecure origin, permissions). Leave the code visible to copy manually.
    }
  }

  const stats = [
    { label: "Referred", value: String(referral.referred) },
    { label: "Verified", value: String(referral.verified) },
    { label: "Earned", value: compact(referral.earned) },
  ];

  return (
    <div className="flex flex-col gap-4 rounded-lg bg-blue p-[22px] text-white">
      <h2 className="m-0 text-base font-bold">Invite &amp; earn</h2>
      <p className="m-0 text-sm leading-relaxed text-gray-200">
        Earn {formatMoney(referral.rewardPerReferral)} in your Reward Wallet when a friend verifies and makes a qualifying deposit.
      </p>
      <div className="flex items-center gap-2 rounded-xl bg-white/10 py-1.5 pr-1.5 pl-4">
        <span className="flex-1 truncate font-bold tracking-[.08em]">{referral.code}</span>
        <button
          type="button"
          onClick={copy}
          className="h-9 min-w-[76px] rounded-full bg-orange px-4 text-[13px] font-bold text-white transition-colors duration-300 hover:bg-white hover:text-blue"
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <span className="sr-only" aria-live="polite">
          {copied ? "Referral code copied" : ""}
        </span>
      </div>
      <dl className="m-0 grid grid-cols-3 gap-2.5 text-center">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col-reverse gap-0.5 rounded-lg bg-white/10 px-1.5 py-3">
            <dt className="text-[11px] text-gray-200">{s.label}</dt>
            <dd className="m-0 text-xl font-extrabold">{s.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
