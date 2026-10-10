"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { proConnectCodeAction, proTestPostAction } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";

type State = { chatId: string | null; title: string | null; link: string | null; fromEnv: boolean };

/** Connect the private AI Tips Pro channel by posting a one-time code in it (no channel ids to look up). */
export function ProChannelCard({ state, botReady }: { state: State; botReady: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const connected = Boolean(state.chatId);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">AI Tips Pro channel (private Telegram)</h3>
        <StatusBadge tone={connected ? "success" : "neutral"}>{connected ? `Connected · ${state.title ?? state.chatId}` : "Not connected"}</StatusBadge>
      </div>
      {connected && state.link && (
        <p className="m-0 break-all text-xs text-muted">
          Invite link Pro members see: <a href={state.link} target="_blank" rel="noopener noreferrer">{state.link}</a>
          {state.fromEnv ? " · posting to TELEGRAM_PRO_CHAT from Vercel" : ""}
        </p>
      )}
      {!botReady ? (
        <p className="m-0 text-sm text-muted">Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in Vercel first.</p>
      ) : (
        <>
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-sm text-body">
            <li>In Telegram, create a <strong>private channel</strong> (e.g. &quot;Wealthora AI Tips Pro 💎&quot;).</li>
            <li>Add your bot to it as an <strong>admin</strong>, with &quot;Post messages&quot; and &quot;Invite users via link&quot; on.</li>
            <li>Press the button below and post the line it gives you <strong>in the channel</strong>. The bot connects it, makes the invite link and deletes your post.</li>
          </ol>
          {code && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-orange bg-orange-tint p-3">
              <code className="text-lg font-extrabold tracking-wider">/pro {code}</code>
              <button type="button" onClick={() => navigator.clipboard?.writeText(`/pro ${code}`).then(() => setMsg({ ok: true, text: "Copied. Paste it in the channel and send." }))} className="h-8 rounded-md bg-orange px-3 text-xs font-bold text-white">
                Copy
              </button>
              <span className="text-xs text-muted">Works for 15 minutes. Then press &quot;Check&quot;.</span>
            </div>
          )}
          {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const r = await proConnectCodeAction();
                  if (r?.code) {
                    setCode(r.code);
                    setMsg(null);
                  } else setMsg({ ok: false, text: r?.error ?? "Something went wrong." });
                })
              }
              className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
            >
              {connected ? "Connect a different channel" : "Get a connect code"}
            </button>
            {code && (
              <button type="button" disabled={pending} onClick={() => router.refresh()} className="h-10 rounded-lg border border-line px-4 text-sm font-bold">
                Check
              </button>
            )}
            {connected && (
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    const r = await proTestPostAction();
                    setMsg(r?.success ? { ok: true, text: r.success } : { ok: false, text: r?.error ?? "Failed." });
                  })
                }
                className="h-10 rounded-lg border border-line px-4 text-sm font-bold"
              >
                Send a test post
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
