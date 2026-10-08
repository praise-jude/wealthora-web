"use client";

import { FaGift } from "react-icons/fa6";
import { giftAction, type GiftState } from "@/app/actions/gifts";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;

/** Gift a friend a free bet from your wallet. */
export function GiftCard({ max, sent }: { max: number; sent: { to: string; amount: number; at: string }[] }) {
  const [state, onSubmit, pending] = useFormAction<GiftState>(giftAction);
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 flex items-start gap-2 text-sm leading-relaxed text-body">
        <FaGift className="mt-0.5 flex-none text-orange" aria-hidden />
        Send a friend on Wealthora Bet a free bet, paid from your wallet. If it wins, they keep the winnings. Up to {naira(max)} a gift.
      </p>
      <form onSubmit={onSubmit} className="grid gap-2 sm:grid-cols-[1fr_140px_auto]">
        <input name="to" required placeholder="Friend's email or phone number" autoComplete="off" className={input} aria-label="Friend's email or phone number" />
        <input name="amount" required inputMode="decimal" placeholder="Amount (₦)" className={input} aria-label="Amount (₦)" />
        <button type="submit" disabled={pending} className="h-11 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Sending…" : "Send gift"}
        </button>
      </form>
      {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
      {sent.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-muted">
          {sent.map((g, i) => (
            <li key={i}>
              {naira(g.amount)} to {g.to} · {new Date(g.at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
