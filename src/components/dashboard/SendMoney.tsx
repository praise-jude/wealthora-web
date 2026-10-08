"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FaCopy, FaPaperPlane, FaWhatsapp } from "react-icons/fa6";
import { sendMoneyAction, type SendState } from "@/app/actions/transfers";
import { useFormAction } from "@/lib/useFormAction";
import { PasswordInput } from "@/components/ui/PasswordInput";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

type Row = { ref: string; amount: number; direction: "in" | "out"; description: string; at: string };

/** My Wallet ID (to receive), and sending money to another member's Wallet ID, with a confirm step showing who it goes to. */
export function SendMoney({ myId, history, limits, twoStep }: { myId: string; history: Row[]; limits: { max: number; daily: number; admin: boolean }; twoStep: boolean }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<SendState>(sendMoneyAction);
  const [copied, setCopied] = useState(false);
  const [fresh, setFresh] = useState(0);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const confirm = state?.confirm && !state.success ? state.confirm : null;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-black p-5 text-white">
        <span className="text-xs text-gray-400">My Wallet ID: share it to receive money</span>
        <span className="font-mono text-2xl font-extrabold tracking-wider">{myId}</span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(myId);
              setCopied(true);
            }}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-white/25 px-4 text-xs font-bold hover:border-orange"
          >
            <FaCopy aria-hidden /> {copied ? "Copied" : "Copy"}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(`Send money to my Wealthora Bet wallet. My Wallet ID: ${myId}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-success px-4 text-xs font-bold text-white no-underline"
          >
            <FaWhatsapp aria-hidden /> Share
          </a>
        </div>
      </div>

      <form key={fresh} onSubmit={onSubmit} className="flex min-w-0 flex-col gap-3">
        {!confirm ? (
          <>
            <label className={label}>
              Their Wallet ID
              <input name="code" required placeholder="WB-7K3M-9QX2" autoComplete="off" className={`${input} font-mono uppercase tracking-wider`} />
            </label>
            <div className="grid grid-cols-2 gap-3 [&>label]:min-w-0">
              <label className={label}>
                Amount (₦)
                <input name="amount" required inputMode="decimal" placeholder="2000" className={input} />
              </label>
              <label className={label}>
                Note (optional)
                <input name="note" maxLength={100} placeholder="For the match" className={input} />
              </label>
            </div>
            <button type="submit" disabled={pending} className="inline-flex h-11 w-fit items-center gap-2 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
              <FaPaperPlane aria-hidden /> {pending ? "Checking…" : "Continue"}
            </button>
          </>
        ) : (
          <>
            <input type="hidden" name="code" value={confirm.code} />
            <input type="hidden" name="amount" value={confirm.amount} />
            <input type="hidden" name="note" value={confirm.note} />
            <p className="m-0 rounded-lg border border-orange/40 bg-orange-tint px-4 py-3 text-sm text-ink">
              Send <strong>₦{Number(confirm.amount).toLocaleString("en-US")}</strong> to <strong>{confirm.name}</strong> ({confirm.code})?
              <br />
              <span className="text-xs text-muted">Check the name. Transfers can&apos;t be reversed.</span>
            </p>
            <label className={label}>
              Your password, to confirm
              <PasswordInput name="password" required autoComplete="current-password" className={input} />
            </label>
            {twoStep && (
              <label className={label}>
                6-digit code from your authenticator app
                <input name="totp" required inputMode="numeric" autoComplete="one-time-code" maxLength={10} className={`${input} font-mono tracking-widest`} />
              </label>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={pending} className="h-11 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
                {pending ? "Sending…" : "Send now"}
              </button>
              <button type="button" onClick={() => setFresh((n) => n + 1)} className="h-11 rounded-lg border border-line px-4 text-sm font-semibold">
                Cancel
              </button>
            </div>
          </>
        )}
        {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
        {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
        <p className="m-0 text-xs leading-relaxed text-muted">
          {limits.admin
            ? "As an admin you can send any amount from your wallet. Two-step login is required."
            : `Up to ${naira(limits.max)} a transfer and ${naira(limits.daily)} a day. You need verified KYC. Money you receive must be played once before it can be withdrawn.`}
        </p>
      </form>

      {history.length > 0 && (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 p-0 text-sm lg:col-span-2">
          {history.map((h) => (
            <li key={h.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{h.description}</span>
                <span className="text-xs text-muted">
                  {h.ref} · {new Date(h.at).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
              </span>
              <strong className={h.direction === "in" ? "text-success" : "text-ink"}>
                {h.direction === "in" ? "+" : "−"}
                {naira(h.amount)}
              </strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
