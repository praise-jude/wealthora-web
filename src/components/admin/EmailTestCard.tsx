"use client";

import { sendTestEmail, type TelegramState } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useFormAction } from "@/lib/useFormAction";

/** Email status and a "send a test email" form (super admin). Shows exactly what the mail server replied when it fails. */
export function EmailTestCard({ ready, from, canSend, defaultTo }: { ready: boolean; from: string; canSend: boolean; defaultTo: string }) {
  const [state, onSubmit, pending] = useFormAction<TelegramState>(sendTestEmail);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">Email (password resets, email confirmation, alerts)</h3>
        <StatusBadge tone={ready ? "success" : "neutral"}>{ready ? `Set up · from ${from}` : "Not set up"}</StatusBadge>
      </div>
      {state?.error && (
        <p role="alert" className="m-0 break-words rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 break-words rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
      {ready && canSend && (
        <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Send a test email to
            <input name="to" type="email" required defaultValue={defaultTo} className="h-10 w-72 max-w-full rounded-lg border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
          </label>
          <button type="submit" disabled={pending} className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Sending…" : "Send test email"}
          </button>
        </form>
      )}
    </div>
  );
}
