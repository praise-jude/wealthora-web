"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FaBell, FaBellSlash } from "react-icons/fa6";
import { toggleReminderAction } from "@/app/actions/reminders";

/** "Remind me": a notification 15 minutes before kick-off and one with the final score. Visitors are asked to sign in. */
export function RemindButton({ fixtureId, following, signedIn }: { fixtureId: string; following: boolean; signedIn: boolean }) {
  const [on, setOn] = useState(following);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const cls = "inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold no-underline";
  if (!signedIn)
    return (
      <Link href="/sign-up" prefetch={false} className={`${cls} border-line hover:border-orange hover:text-orange`}>
        <FaBell aria-hidden /> Remind me (free account)
      </Link>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        aria-pressed={on}
        onClick={() =>
          run(async () => {
            const r = await toggleReminderAction(fixtureId);
            if (r.ok) {
              setOn(r.following);
              setMsg(r.following ? "We'll remind you before kick-off and send the final score." : "Reminder removed.");
            } else setMsg(r.error);
          })
        }
        className={`${cls} ${on ? "border-orange bg-orange-tint text-orange" : "border-line hover:border-orange hover:text-orange"}`}
      >
        {on ? <FaBellSlash aria-hidden /> : <FaBell aria-hidden />} {on ? "Reminder on" : "Remind me"}
      </button>
      {msg && <span role="status" className="text-xs text-muted">{msg}</span>}
    </span>
  );
}
