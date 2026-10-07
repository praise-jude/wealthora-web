"use client";

import { useState, type FormEvent } from "react";
import { reviewKyc } from "@/app/actions/kyc";

const field = "h-9 rounded-md border border-line bg-field px-2 text-[13px] text-ink focus:border-orange focus:outline-none";

export function KycReviewRow({
  submission,
}: {
  submission: { id: string; seq: string; user_id: string; user_seq: string; name: string; email: string; id_type: string; id_last4: string; dob: string | null; submitted: string; autoCheck?: string | null };
}) {
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const s = submission;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setPending(true);
    try {
      const res = await reviewKyc(form);
      if (res.ok) setDone(res.message);
      else setError(res.error);
    } catch {
      setError("Couldn't reach the server. Nothing was changed. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 border-t border-line-soft px-5 py-4 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 flex-col text-[13px]">
        <span className="font-semibold">
          {s.name} <span className="font-mono text-xs font-normal text-muted">USR-{s.user_seq} · KYC-{s.seq}</span>
        </span>
        <span className="text-xs text-muted">
          {s.email} · {s.id_type} ending {s.id_last4} · {s.dob ? `born ${s.dob}` : "no date of birth given"} · submitted {s.submitted}
        </span>
        {s.autoCheck && <span className="block text-xs font-semibold text-warning">Automatic check: {s.autoCheck}</span>}
      </div>
      {done ? (
        <span className="text-xs font-semibold text-success">{done} · logged</span>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={s.id} />
          <select name="decision" aria-label="Decision" className={field} defaultValue="verified">
            <option value="verified">Verify</option>
            <option value="additional_info">Request info</option>
            <option value="rejected">Reject</option>
          </select>
          <select name="level" aria-label="KYC level" className={field} defaultValue="1">
            <option value="1">Level 1</option>
            <option value="2">Level 2</option>
          </select>
          <input name="reason" required minLength={5} maxLength={500} placeholder="Reason (audit log)" aria-label="Reason" className={`${field} w-52`} />
          <button type="submit" disabled={pending} className="h-9 rounded-md bg-blue px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
            {pending ? "Saving…" : "Submit"}
          </button>
          {error && (
            <span role="alert" className="w-full text-xs text-danger">
              {error}
            </span>
          )}
        </form>
      )}
    </li>
  );
}
