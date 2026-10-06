"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { saveLimit, takeBreak, type RgFormState } from "@/app/actions/rg";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const submit = "h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white hover:bg-blue disabled:opacity-60";

function Notice({ state }: { state: RgFormState }) {
  return (
    <>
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
    </>
  );
}

/** One limit: what it is now, any change that is waiting, and a small form to change it. */
export function LimitRow({ limitKey, label, help, current, pending }: { limitKey: string; label: string; help: string; current: string | null; pending: string | null }) {
  const [state, onSubmit, busy] = useFormAction<RgFormState>(saveLimit);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) {
      ref.current?.reset();
      router.refresh();
    }
  }, [state, router]);

  return (
    <li className="flex flex-col gap-3 border-t border-line-soft py-4 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
          <span className="text-sm font-bold">{label}</span>
          <span className="text-xs leading-relaxed text-muted">{help}</span>
        </div>
        <span className="text-sm font-extrabold tabular-nums">{current ?? "No limit"}</span>
        <button type="button" onClick={() => setOpen(!open)} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange">
          {open ? "Close" : current ? "Change" : "Set a limit"}
        </button>
      </div>
      {pending && <p className="m-0 rounded-md bg-field px-3 py-2 text-xs text-body">{pending}</p>}
      <Notice state={state} />
      {open && (
        <form ref={ref} onSubmit={onSubmit} className="flex flex-col gap-3 rounded-lg bg-field p-4">
          <input type="hidden" name="key" value={limitKey} />
          <label className="flex max-w-xs flex-col gap-1 text-xs font-semibold">
            New limit (₦)
            <input name="amount" inputMode="numeric" maxLength={13} placeholder="e.g. 20000" className={input} autoComplete="off" />
          </label>
          {current && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="remove" className="size-4 accent-orange" /> Remove this limit instead
            </label>
          )}
          <p className="m-0 text-xs leading-relaxed text-muted">A lower limit applies straight away. A higher limit, or removing it, only applies after 24 hours, so you have time to change your mind.</p>
          <button type="submit" disabled={busy} className={submit}>
            {busy ? "Saving…" : "Save"}
          </button>
        </form>
      )}
    </li>
  );
}

/** Start a time-out or a self-exclusion. */
export function BreakForm({ kind, options, running }: { kind: "timeout" | "exclusion"; options: { days: number; label: string }[]; running: boolean }) {
  const [state, onSubmit, busy] = useFormAction<RgFormState>(takeBreak);
  const router = useRouter();
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const exclusion = kind === "exclusion";

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <Notice state={state} />
      <input type="hidden" name="kind" value={kind} />
      <label className="flex max-w-xs flex-col gap-1 text-xs font-semibold">
        For how long
        <select name="days" defaultValue={options[0]?.days} className={input}>
          {options.map((o) => (
            <option key={o.days} value={o.days}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-start gap-2.5 text-xs leading-relaxed text-body">
        <input type="checkbox" name="confirm" required className="mt-0.5 size-4 accent-orange" />
        <span>
          I understand that I won&apos;t be able to bet or deposit until it ends, and that it <strong>can&apos;t be shortened or cancelled</strong>
          {exclusion ? ", not even by contacting support" : ""}. I can still withdraw my money.
        </span>
      </label>
      <button type="submit" disabled={busy} className={`${submit} ${exclusion ? "bg-danger hover:bg-danger hover:opacity-90" : ""}`}>
        {busy ? "Starting…" : running ? (exclusion ? "Change to self-exclusion / make it longer" : "Make my time-out longer") : exclusion ? "Exclude myself" : "Start time-out"}
      </button>
    </form>
  );
}
