"use client";

import { useState, useTransition } from "react";
import { partnerLeadAction } from "@/app/actions/developer";

const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

/** Enquiry form for operators who want to license the games. */
export function PartnerForm() {
  const [f, setF] = useState({ company: "", name: "", email: "", country: "", licence: "", message: "" });
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  if (msg?.success) return <p className="m-0 rounded-xl bg-success-tint p-5 text-sm text-success">{msg.success}</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          const r = await partnerLeadAction(f);
          setMsg(r.ok ? { success: r.message } : { error: r.error });
        });
      }}
      className="grid gap-3 rounded-xl border border-line bg-card p-5 sm:grid-cols-2"
    >
      <strong className="text-base sm:col-span-2">Talk to us</strong>
      <label className={label}>
        Company
        <input required value={f.company} onChange={set("company")} maxLength={100} className={input} />
      </label>
      <label className={label}>
        Your name
        <input required value={f.name} onChange={set("name")} maxLength={80} className={input} />
      </label>
      <label className={label}>
        Work email
        <input required type="email" value={f.email} onChange={set("email")} maxLength={254} className={input} />
      </label>
      <label className={label}>
        Country
        <input value={f.country} onChange={set("country")} maxLength={60} className={input} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Gaming licence (regulator and number)
        <input value={f.licence} onChange={set("licence")} maxLength={120} className={input} />
      </label>
      <label className={`${label} sm:col-span-2`}>
        Message
        <textarea value={f.message} onChange={set("message")} maxLength={2000} rows={4} className="rounded-lg border border-line bg-field p-3 text-sm text-ink focus:border-orange focus:outline-none" />
      </label>
      {msg?.error && <p className="m-0 text-sm text-danger sm:col-span-2">{msg.error}</p>}
      <button type="submit" disabled={pending} className="h-11 rounded-lg bg-orange px-5 text-sm font-bold text-white disabled:opacity-60 sm:col-span-2 sm:w-fit">
        {pending ? "Sending…" : "Send enquiry"}
      </button>
    </form>
  );
}
