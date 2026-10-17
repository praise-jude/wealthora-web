"use client";

import { useState, useTransition } from "react";
import { FaTelegram } from "react-icons/fa6";
import { proJoinLinkAction } from "@/app/actions/tipspro";

/** Gets the member's own link to the Pro channel and opens it. Telegram then asks to join, and the bot lets them in. */
export function ProJoinButton() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, run] = useTransition();
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await proJoinLinkAction();
            if (r.ok) {
              setMsg("Opening Telegram… tap “Request to join” and you're let in within seconds.");
              window.location.href = r.link;
            } else setMsg(r.error);
          })
        }
        className="inline-flex h-10 w-fit items-center gap-2 rounded-lg bg-[#229ED9] px-4 text-sm font-bold text-white disabled:opacity-60"
      >
        <FaTelegram aria-hidden /> {pending ? "Getting your link…" : "Join the Pro Telegram channel"}
      </button>
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
    </span>
  );
}
