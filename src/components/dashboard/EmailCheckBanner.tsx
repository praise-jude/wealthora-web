"use client";

import { useState, useTransition } from "react";
import { resendEmailCheck } from "@/app/actions/emailverify";

/** Reminder for members who haven't confirmed their email yet (withdrawals and sending money wait for it). */
export function EmailCheckBanner({ email }: { email: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-orange bg-orange-tint px-[clamp(16px,3vw,32px)] py-2.5 text-sm text-ink">
      <span>
        <strong>Confirm your email.</strong> We sent a link to {email}. You need it before you can withdraw or send money.
        {msg && <span className={`ml-2 font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      </span>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await resendEmailCheck();
            setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
          })
        }
        className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"
      >
        {pending ? "Sending…" : "Send the link again"}
      </button>
    </div>
  );
}
