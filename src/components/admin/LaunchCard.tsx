"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { pauseBettingAction, resumeBettingAction } from "@/app/actions/launch";

type Check = { name: string; ok: boolean; must: boolean; detail: string };

/** Launch checklist (green / red, must-have or optional) and the panic button that pauses all real-money betting. */
export function LaunchCard({ checks, bettingOn, canManage }: { checks: Check[]; bettingOn: boolean; canManage: boolean }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [licence, setLicence] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const blockers = checks.filter((c) => c.must && !c.ok).length;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="m-0 text-sm font-bold">Launch checklist</h3>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${blockers ? "bg-danger-tint text-danger" : "bg-success-tint text-success"}`}>
          {blockers ? `${blockers} must-fix item${blockers === 1 ? "" : "s"}` : "Ready for launch"}
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {checks.map((c) => (
          <li key={c.name} className="flex items-start gap-2 rounded-md bg-field px-3 py-2 text-sm">
            <span aria-hidden className="pt-0.5">{c.ok ? "✅" : c.must ? "❌" : "⚪"}</span>
            <span className="flex flex-col">
              <strong>
                {c.name}
                {!c.must && !/: (On|Off)$/.test(c.name) && <span className="font-normal text-muted"> (optional)</span>}
              </strong>
              <span className="text-xs text-muted">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>

      {canManage && (
        <div className={`flex flex-col gap-2 rounded-lg border p-3 ${bettingOn ? "border-success" : "border-line"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-sm">Real-money betting</strong>
            <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${bettingOn ? "bg-success text-white" : "bg-field text-muted"}`}>{bettingOn ? "ON" : "OFF"}</span>
          </div>
          {!bettingOn && (
            <>
              <label className="flex items-start gap-2 text-xs">
                <input type="checkbox" checked={licence} onChange={(e) => setLicence(e.target.checked)} className="mt-0.5 size-4 accent-orange" />
                I confirm Wealthora Bet holds the betting licence needed to take real-money bets.
              </label>
              <button
                type="button"
                disabled={pending || !licence}
                onClick={() =>
                  confirm("Switch real-money betting ON for all members?") &&
                  run(async () => {
                    const r = await resumeBettingAction(licence);
                    setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                    router.refresh();
                  })
                }
                className="h-10 w-fit rounded-lg bg-success px-5 text-sm font-bold text-white disabled:opacity-50"
              >
                Turn ON
              </button>
            </>
          )}
          {bettingOn && <span className="text-xs text-muted">To turn it off, use the red button below (give a reason).</span>}
        </div>
      )}

      {canManage && bettingOn && (
        <div className="flex flex-col gap-2 rounded-lg border border-danger p-3">
          <strong className="text-sm text-danger">⛔ Turn OFF real-money betting</strong>
          <span className="text-xs text-muted">Stops every new real-money bet and game at once (wrong odds, a feed problem, suspected fraud). Members can still withdraw and cash out.</span>
          <div className="flex flex-wrap gap-2">
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Why? e.g. wrong odds on a match" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink" />
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                confirm("Pause ALL real-money betting now?") &&
                run(async () => {
                  const r = await pauseBettingAction(reason);
                  setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                  router.refresh();
                })
              }
              className="h-10 rounded-lg bg-danger px-4 text-sm font-bold text-white disabled:opacity-60"
            >
              Turn OFF now
            </button>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
