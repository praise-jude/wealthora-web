"use client";

import { useState, useTransition } from "react";
import { postTipsNowAction, type TelegramState } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";

export type TipsChannel = { chat: string | null; found: boolean; title: string | null; canPost: boolean; error: string | null };

/** The AI Tips Telegram channel: which one the site posts to, whether the bot can post, and "Post today's tips now". */
export function TipsChannelCard({ status }: { status: TipsChannel }) {
  const [msg, setMsg] = useState<TelegramState>(undefined);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">AI Tips Telegram channel</h3>
        <StatusBadge tone={status.canPost ? "success" : status.chat ? "warning" : "neutral"}>{status.canPost ? "Ready to post" : status.chat ? "Can't post" : "Not set"}</StatusBadge>
      </div>
      <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">TELEGRAM_TIPS_CHAT</dt>
        <dd className="m-0 font-mono">{status.chat ?? "(not set)"}</dd>
        <dt className="text-muted">Channel</dt>
        <dd className="m-0">{status.found ? (status.title ?? "found") : "not found"}</dd>
        <dt className="text-muted">Bot can post</dt>
        <dd className="m-0">{status.canPost ? "yes" : "no"}</dd>
      </dl>
      {status.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{status.error}</p>}
      <p className="m-0 text-xs text-muted">The tips picture and list post by themselves every morning from 08:00, and yesterday&apos;s results after the matches. This button posts today&apos;s tips now (once a day).</p>
      <button
        type="button"
        disabled={pending || !status.canPost}
        onClick={() => run(async () => setMsg(await postTipsNowAction()))}
        className="h-10 w-fit rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-50"
      >
        {pending ? "Posting…" : "Post today's tips now"}
      </button>
      {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-xs text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">{msg.success}</p>}
    </div>
  );
}
