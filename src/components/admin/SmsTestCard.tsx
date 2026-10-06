"use client";

import { sendTestSms, type TelegramState } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useFormAction } from "@/lib/useFormAction";

/** SMS status and a "send a test message" form (super admin). Shows exactly what the provider replied when it fails. */
export function SmsTestCard({ ready, sender, canSend, defaultPhone }: { ready: boolean; sender: string; canSend: boolean; defaultPhone: string }) {
  const [state, onSubmit, pending] = useFormAction<TelegramState>(sendTestSms);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">SMS alerts (Termii)</h3>
        <StatusBadge tone={ready ? "success" : "neutral"}>{ready ? `On · sender ${sender}` : "Not set up"}</StatusBadge>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">
        Members who tick SMS alerts in their Settings get a text for bet results, deposits and withdrawals. Each text uses your Termii credit. The sender name must be approved by Termii, or messages are refused.
      </p>
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
        </p>
      )}
      {ready && canSend && (
        <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Send a test message to
            <input name="phone" type="tel" required defaultValue={defaultPhone} placeholder="0805 377 4667" className="h-10 w-56 rounded-lg border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
          </label>
          <button type="submit" disabled={pending} className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Sending…" : "Send test SMS"}
          </button>
        </form>
      )}
    </div>
  );
}
