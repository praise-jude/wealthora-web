"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { markTicketPaidAction } from "@/app/actions/tickets";

/** "Mark as paid" for a winning cash ticket, so the same ticket can't be paid out twice. */
export function MarkPaidButton({ betRef, amount }: { betRef: string; amount: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!window.confirm(`Have you paid ${amount} in cash for ${betRef}? This can't be undone.`)) return;
          start(async () => {
            setMsg(await markTicketPaidAction(betRef));
            router.refresh();
          });
        }}
        className="h-9 rounded-md bg-success px-5 text-sm font-bold text-white disabled:opacity-60"
      >
        {pending ? "Saving…" : `Mark as paid (${amount})`}
      </button>
      {msg?.error && <p className="m-0 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 text-sm text-success">{msg.success}</p>}
    </div>
  );
}
