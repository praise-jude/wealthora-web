"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { sendNotification, type BroadcastState } from "@/app/actions/notifications-admin";
import { useFormAction } from "@/lib/useFormAction";

const input = "w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";

export function BroadcastForm() {
  const [state, onSubmit, pending] = useFormAction<BroadcastState>(sendNotification);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      router.refresh();
    }
  }, [state, router]);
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
      <Audience />
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Title
        <input name="title" required minLength={3} maxLength={150} className={`${input} h-10`} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Message
        <textarea name="body" required minLength={5} maxLength={900} rows={4} className={`${input} py-2`} />
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Sending…" : "Send"}
      </button>
    </form>
  );
}

function Audience() {
  const [audience, setAudience] = useState("all");
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,240px),1fr))] gap-3">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Send to
        <select name="audience" value={audience} onChange={(e) => setAudience(e.target.value)} className={`${input} h-10`}>
          <option value="all">Every member</option>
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
  );
}
