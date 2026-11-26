"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveKycReminderAction, type BroadcastState } from "@/app/actions/notifications-admin";
import type { KycReminder } from "@/lib/kycreminder";
import { useFormAction } from "@/lib/useFormAction";

const input = "w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

/** The automatic KYC reminder: switch, how often, how many times, email, and the text members get. */
export function KycReminderForm({ value, waiting, emailReady }: { value: KycReminder; waiting: number; emailReady: boolean }) {
  const [state, onSubmit, pending] = useFormAction<BroadcastState>(saveKycReminderAction);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      {state?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
      <label className="flex items-start gap-2 text-sm font-semibold">
        <input type="checkbox" name="on" defaultChecked={value.on} className="mt-1 size-4 accent-orange" />
        <span>
          Keep reminding members to finish KYC
          <span className="block text-xs font-normal text-muted">{waiting} member{waiting === 1 ? "" : "s"} still have to send it (never sent, rejected or asked for more). It stops for each one as soon as they send it.</span>
        </span>
      </label>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Every (days)
          <input name="days" type="number" min={1} max={30} required defaultValue={value.days} className={`${input} h-10`} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Most reminders per member
          <input name="max" type="number" min={1} max={20} required defaultValue={value.max} className={`${input} h-10`} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Title
        <input name="title" required minLength={3} maxLength={150} defaultValue={value.title} className={`${input} h-10`} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Message
        <textarea name="body" required minLength={5} maxLength={900} rows={4} defaultValue={value.body} className={`${input} py-2`} />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="email" defaultChecked={value.email && emailReady} disabled={!emailReady} className="mt-1 size-4 accent-orange" />
        <span>
          Also send by email
          <span className="block text-xs text-muted">{emailReady ? "With a “Finish my KYC” button to their Profile. Members also get it in Notifications and as a push alert." : "Email isn't set up yet (SMTP settings in the server settings)."}</span>
        </span>
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
