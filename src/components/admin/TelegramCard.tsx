"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { activateTelegramWebhook } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";

export type TelegramStatus = {
  tokenSet: boolean;
  secretSet: boolean;
  chatSet: boolean;
  webhookUrl: string;
  pending: number;
  lastError: string | null;
  canActivate: boolean;
};

/** Telegram status and the one-click "Activate webhook" button (super admin). */
export function TelegramCard({ status }: { status: TelegramStatus }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const active = Boolean(status.webhookUrl);
  const ready = status.tokenSet && status.secretSet;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">Telegram bot</h3>
        <StatusBadge tone={active ? "success" : ready ? "warning" : "neutral"}>{active ? "Webhook active" : ready ? "Ready to activate" : "Not configured"}</StatusBadge>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-body">
        <li>Bot token: {status.tokenSet ? "set" : "missing (TELEGRAM_BOT_TOKEN)"}</li>
        <li>Webhook secret: {status.secretSet ? "set" : "missing (TELEGRAM_WEBHOOK_SECRET)"}</li>
        <li>Admin alert chat: {status.chatSet ? "set" : "missing (TELEGRAM_ADMIN_CHAT_ID). Message the bot /chatid to find it."}</li>
        {active && <li className="break-all">Webhook: {status.webhookUrl}</li>}
        {active && <li>Waiting updates: {status.pending}</li>}
        {status.lastError && <li className="text-danger">Telegram&apos;s last error: {status.lastError}</li>}
      </ul>
      {status.canActivate && (
        <button
          type="button"
          disabled={busy || !ready}
          className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
          onClick={async () => {
            setBusy(true);
            const r = await activateTelegramWebhook();
            setBusy(false);
            setMsg({ ok: !r?.error, text: r?.error ?? r?.success ?? "" });
            router.refresh();
          }}
        >
          {busy ? "Activating…" : active ? "Re-activate webhook" : "Activate webhook"}
        </button>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "m-0 text-xs text-success" : "m-0 text-xs text-danger"}>
          {msg.text}
        </p>
      )}
    </div>
  );
}
