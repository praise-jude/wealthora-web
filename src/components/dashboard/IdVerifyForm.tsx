"use client";

import { useState } from "react";
import { verifyId, type IdVerifyState } from "@/app/actions/idservice";
import { useFormAction } from "@/lib/useFormAction";

const LABELS: Record<string, { name: string; placeholder: string; hint: string }> = {
  nin: { name: "NIN", placeholder: "11-digit NIN", hint: "National Identification Number: name, date of birth and photo." },
  bvn: { name: "BVN", placeholder: "11-digit BVN", hint: "Bank Verification Number: name, date of birth and phone." },
  phone: { name: "Phone number", placeholder: "e.g. 08031234567", hint: "Who a Nigerian phone number is registered to." },
  cac: { name: "CAC business", placeholder: "CAC number, e.g. 1234567", hint: "A registered business: name, status and address." },
};

/** The paid check form. `prices` = kobo for each check on sale. */
export function IdVerifyForm({ prices }: { prices: Record<string, number> }) {
  const kinds = Object.keys(prices);
  const [kind, setKind] = useState(kinds[0] ?? "nin");
  const [state, onSubmit, pending] = useFormAction<IdVerifyState>(verifyId);
  const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
  return (
    <form onSubmit={onSubmit} className="flex max-w-xl flex-col gap-3">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p role="status" className="m-0 flex flex-col gap-1 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {state.success}
          {state.reportId && (
            <a href={`/dashboard/verify-id/${state.reportId}`} className="w-fit font-bold text-success underline">
              View and print the report
            </a>
          )}
        </p>
      )}
      <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
        <legend className="mb-1 text-xs font-semibold">What do you want to verify?</legend>
        {kinds.map((k) => (
          <label key={k} className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2 text-sm ${kind === k ? "border-orange bg-orange-tint" : "border-line bg-field"}`}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />
            <strong>{LABELS[k]?.name ?? k}</strong>
            <span className="text-xs text-muted">{naira(prices[k]!)}</span>
          </label>
        ))}
      </fieldset>
      <p className="m-0 text-xs text-muted">{LABELS[kind]?.hint}</p>
      <div className="flex flex-wrap gap-2">
        {kind === "cac" && (
          <select name="companyType" defaultValue="RC" aria-label="Registration type" className="h-11 rounded-lg border border-line bg-field px-2 text-sm text-ink focus:border-orange focus:outline-none">
            <option value="RC">Company (RC)</option>
            <option value="BN">Business name (BN)</option>
            <option value="IT">Incorporated trustees (IT)</option>
          </select>
        )}
        <input
          key={kind}
          name="number"
          required
          inputMode="numeric"
          maxLength={16}
          placeholder={LABELS[kind]?.placeholder}
          aria-label={LABELS[kind]?.name}
          className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none"
        />
      </div>
      <label className="flex items-start gap-2 text-xs text-body">
        <input type="checkbox" name="consent" required className="mt-0.5 accent-orange" />
        <span>
          This ID is mine, or its owner has agreed to this check. I understand the fee is taken from my wallet, also when no record is found (it&apos;s refunded only if the
          check can&apos;t be carried out).
        </span>
      </label>
      <button type="submit" disabled={pending} className="h-11 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Checking…" : `Verify for ${naira(prices[kind] ?? 0)}`}
      </button>
    </form>
  );
}
