"use client";

import { applyToBeAgent, type AgentState } from "@/app/actions/agents";
import { useFormAction } from "@/lib/useFormAction";

/** CAC registration types (kept here: idcheck.ts is server-only code). Same keys as CAC_TYPES there. */
const CAC_LABELS = { RC: "Company (RC)", BN: "Business name (BN)", IT: "Incorporated trustees (IT)" };

/** Shown to members who aren't agents: a short application the team reviews. */
export function AgentApply() {
  const [state, onSubmit, pending] = useFormAction<AgentState>(applyToBeAgent);
  if (state?.success)
    return (
      <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
        {state.success}
      </p>
    );
  return (
    <form onSubmit={onSubmit} className="flex max-w-xl flex-col gap-3">
      {state?.error && (
        <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
          {state.error}
        </p>
      )}
      <label className="flex flex-col gap-1 text-xs font-semibold">
        How will you bring in members?
        <textarea
          name="about"
          required
          minLength={20}
          maxLength={1500}
          rows={5}
          className="w-full rounded-lg border border-line bg-field px-3 py-2 text-sm font-normal text-ink placeholder:text-muted focus:border-orange focus:outline-none"
          placeholder="For example: where you are based, whether you run a shop or a social media page, and roughly how many people you can reach."
        />
      </label>
      <fieldset className="m-0 flex flex-col gap-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-semibold">Registered business (optional)</legend>
        <p className="m-0 text-xs text-muted">If your shop is registered with CAC, add its number. We check it with the CAC records.</p>
        <div className="flex flex-wrap gap-2">
          <select name="regType" defaultValue="RC" aria-label="Registration type" className="h-10 rounded-lg border border-line bg-field px-2 text-sm text-ink focus:border-orange focus:outline-none">
            {Object.entries(CAC_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            name="regNumber"
            inputMode="numeric"
            maxLength={14}
            placeholder="CAC number, e.g. 1234567"
            aria-label="CAC registration number"
            className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none"
          />
        </div>
      </fieldset>
      <label className="flex items-start gap-2 text-xs text-body">
        <input type="checkbox" name="consent" required className="mt-0.5 accent-orange" />
        <span>
          I agree that Wealthora Bet may check the phone number on my account, and my business registration if I gave one, with Korapay Identity to verify this
          application. The checks cost ₦100 for the phone and ₦400 for a business number, paid from my wallet (only for checks that are carried out).
        </span>
      </label>
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Sending…" : "Apply to become an agent"}
      </button>
    </form>
  );
}
