"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sendNotification, type BroadcastState } from "@/app/actions/notifications-admin";
import { KYC_BODY, KYC_TITLE } from "@/lib/kycreminder";
import { useFormAction } from "@/lib/useFormAction";

const input = "w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

export function BroadcastForm({ members, kycCount, emailReady }: { members: number; kycCount: number; emailReady: boolean }) {
  const [state, onSubmit, pending] = useFormAction<BroadcastState>(sendNotification);
  const [audience, setAudience] = useState("all");
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      router.refresh();
    }
  }, [state, router]);
  const kyc = audience === "kyc";
  return (
    <form key={state?.success ? `sent-${state.success}` : "compose"} onSubmit={onSubmit} className="flex flex-col gap-3">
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
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Send to
          <select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)} className={`${input} h-10`}>
            <option value="all">Every member ({members})</option>
            <option value="kyc">Members who haven&apos;t finished KYC ({kycCount})</option>
            <option value="one">One member</option>
          </select>
        </label>
        {audience === "one" && (
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Member email
            <input name="email" type="email" required className={`${input} h-10`} autoComplete="off" />
          </label>
        )}
      </div>
      {kyc && <p className="m-0 text-xs text-muted">Members who never sent KYC, were rejected or were asked for more. Those waiting for review and the verified are left out. The reminder text is filled in for you.</p>}
      {/* The key swaps the fields when the KYC reminder is chosen, so its ready text appears (and can still be edited). */}
      <div key={kyc ? "kyc" : "plain"} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Title
          <input name="title" required minLength={3} maxLength={150} defaultValue={kyc ? KYC_TITLE : ""} className={`${input} h-10`} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Message
          <textarea name="body" required minLength={5} maxLength={900} rows={4} defaultValue={kyc ? KYC_BODY : ""} className={`${input} py-2`} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="byEmail" defaultChecked={emailReady} disabled={!emailReady} className="mt-1 size-4 accent-orange" />
        <span>
          Also send by email
          <span className="block text-xs text-muted">{emailReady ? "To each member's sign-up email address, with a button back to the site." : "Email isn't set up yet (SMTP settings in the server settings)."}</span>
        </span>
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
