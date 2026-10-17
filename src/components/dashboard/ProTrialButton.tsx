"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaGem } from "react-icons/fa6";
import { startProTrialAction } from "@/app/actions/tipspro";

/** Starts the member's one free AI Tips Pro trial. */
export function ProTrialButton({ days }: { days: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  return (
    <span className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await startProTrialAction();
            setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
            if (r.ok) router.refresh();
          })
        }
        className="inline-flex h-11 w-fit items-center gap-2 rounded-lg bg-orange px-5 text-sm font-extrabold text-white hover:bg-blue disabled:opacity-60"
      >
        <FaGem aria-hidden /> {pending ? "Starting…" : `Try Pro free for ${days} day${days === 1 ? "" : "s"}`}
      </button>
      {msg && <span role="status" className={`text-sm ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
    </span>
  );
}
