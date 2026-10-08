"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaCoins, FaTicket } from "react-icons/fa6";
import { redeemCoinsAction } from "@/app/actions/coins";
import type { ShopItem } from "@/server/coins";

/** The coin balance, progress to the next item, and the items to swap coins for. */
export function CoinShop({ balance: start, items }: { balance: number; items: ShopItem[] }) {
  const router = useRouter();
  const [balance, setBalance] = useState(start);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const next = items.find((i) => i.cost > balance);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-2xl bg-[linear-gradient(135deg,#7c4a03,#f59e0b)] p-5 text-white">
        <span className="text-xs font-bold uppercase tracking-wide text-white/80">Your Wealth Coins</span>
        <span className="flex items-center gap-2 text-4xl font-black tabular-nums">
          <FaCoins aria-hidden className="text-yellow-200" /> {balance.toLocaleString("en-US")}
        </span>
        {next ? (
          <>
            <div className="h-2 overflow-hidden rounded-full bg-black/25" role="progressbar" aria-valuemin={0} aria-valuemax={next.cost} aria-valuenow={balance} aria-label={`Progress to ${next.name}`}>
              <div className="h-full rounded-full bg-yellow-200" style={{ width: `${Math.min(100, (balance / next.cost) * 100)}%` }} />
            </div>
            <span className="text-sm text-white/90">
              {(next.cost - balance).toLocaleString("en-US")} more coins to a {next.name}: stake ₦{((next.cost - balance) * 100).toLocaleString("en-US")} more.
            </span>
          </>
        ) : (
          <span className="text-sm text-white/90">You can afford anything in the shop!</span>
        )}
      </div>
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((it) => {
          const can = balance >= it.cost;
          return (
            <div key={it.key} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
              <span className="flex items-center gap-2 text-lg font-extrabold">
                <FaTicket aria-hidden className="text-orange" /> {it.name}
              </span>
              <span className="text-sm text-muted">{it.blurb}</span>
              <button
                type="button"
                disabled={!can || pending}
                onClick={() =>
                  run(async () => {
                    setMsg(null);
                    const r = await redeemCoinsAction(it.key);
                    if (r.ok) {
                      setBalance(r.balance);
                      setMsg({ success: r.message });
                    } else setMsg({ error: r.error });
                    router.refresh();
                  })
                }
                className="mt-auto flex h-11 items-center justify-center gap-2 rounded-lg bg-orange text-sm font-extrabold text-white hover:bg-blue disabled:bg-field disabled:text-muted"
              >
                <FaCoins aria-hidden /> {it.cost.toLocaleString("en-US")} coins
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
