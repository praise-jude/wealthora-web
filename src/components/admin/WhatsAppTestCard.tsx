"use client";

import { sendTestWhatsApp, type TelegramState } from "@/app/actions/telegram";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useFormAction } from "@/lib/useFormAction";

/** WhatsApp admin alerts (WhatsApp Cloud API): status, where they go, and a "send a test" form (super admin). */
export function WhatsAppTestCard({ ready, template, numbers, canSend }: { ready: boolean; template: string; numbers: string[]; canSend: boolean }) {
  const [state, onSubmit, pending] = useFormAction<TelegramState>(sendTestWhatsApp);
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">Admin alerts on WhatsApp</h3>
        <StatusBadge tone={ready && numbers.length ? "success" : "neutral"}>{!ready ? "Not set up" : numbers.length ? `On · ${numbers.map((n) => `+${n}`).join(", ")}` : "No numbers"}</StatusBadge>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">
        The admin alerts (deposits and withdrawals to approve, payment and health warnings) also go to the numbers in Admin → Settings → Admin WhatsApp numbers.{" "}
        {template
          ? `They use your approved template "${template}", so they always arrive.`
          : "Meta only delivers them while the number has messaged your WhatsApp business number in the last 24 hours. For alerts that always arrive, create a Utility template whose body is just {{1}} in Meta Business Manager and put its name in WHATSAPP_ALERT_TEMPLATE in the server settings."}
      </p>
      {!ready && <p className="m-0 text-sm text-muted">Set WHATSAPP_TOKEN and WHATSAPP_PHONE_ID in the server settings first.</p>}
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
            Send a test alert to
            <input name="phone" type="tel" required defaultValue={numbers[0] ? `+${numbers[0]}` : ""} placeholder="+2348053774667" className="h-10 w-56 rounded-lg border border-line bg-field px-3 text-sm font-normal text-ink focus:border-orange focus:outline-none" />
          </label>
          <button type="submit" disabled={pending} className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Sending…" : "Send test WhatsApp"}
          </button>
        </form>
      )}
    </div>
  );
}
