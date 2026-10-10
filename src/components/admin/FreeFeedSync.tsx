"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncFreeFeedNowAction, type FeedFormState } from "@/app/actions/feed";

/** "Sync now" for the free feed. */
export function FreeFeedSync() {
  const router = useRouter();
  const [msg, setMsg] = useState<FeedFormState>(undefined);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          run(async () => {
            setMsg(await syncFreeFeedNowAction());
            router.refresh();
          })
        }
        className="h-10 w-fit rounded-lg border border-line px-4 text-sm font-bold hover:border-orange disabled:opacity-60"
      >
        {pending ? "Syncing…" : "Sync now"}
      </button>
      {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">{msg.success}</p>}
    </div>
  );
}
