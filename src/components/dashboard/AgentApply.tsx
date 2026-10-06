"use client";

import { applyToBeAgent, type AgentState } from "@/app/actions/agents";
import { useFormAction } from "@/lib/useFormAction";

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
      <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
        {pending ? "Sending…" : "Apply to become an agent"}
      </button>
    </form>
  );
}
