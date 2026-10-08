"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaScrewdriverWrench } from "react-icons/fa6";
import { runAutoRepairAction } from "@/app/actions/together";
import type { RepairRun } from "@/server/autorepair";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATE: Record<string, [string, string]> = {
  ok: ["✓", "text-success"],
  fixed: ["🔧", "text-blue"],
  warn: ["⚠", "text-warning"],
  error: ["✗", "text-danger"],
};

/** Auto-repair: the latest run's checks, a short history, and a button to run it now. */
export function AutoRepairCard({ runs }: { runs: RepairRun[] }) {
  const router = useRouter();
  const [pending, run] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const last = runs[0];
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-bold">
          <FaScrewdriverWrench className="text-orange" aria-hidden /> Auto-repair
        </span>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(async () => {
              const r = await runAutoRepairAction();
              setMsg(`Done: ${r.fixed} fixed, ${r.warnings} warning${r.warnings === 1 ? "" : "s"}, ${r.errors} error${r.errors === 1 ? "" : "s"}.`);
              router.refresh();
            })
          }
          className="h-9 rounded-lg bg-orange px-4 text-xs font-bold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Checking…" : "Run auto-repair now"}
        </button>
      </div>
      <p className="m-0 text-xs leading-relaxed text-muted">
        Runs by itself about every 10 minutes while the site is in use, and daily. It pays out anything that got stuck, settles finished game rounds, closes abandoned
        games and tidies up. Anything that needs a person is listed as a warning and sent to your Telegram.
      </p>
      {msg && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg}</p>}
      {!last ? (
        <p className="m-0 text-sm text-muted">No run yet. Press &quot;Run auto-repair now&quot;.</p>
      ) : (
        <>
          <span className="text-xs text-muted">
            Last run {when(last.at)} · took {(last.ms / 1000).toFixed(1)}s
          </span>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {last.items.map((i) => (
              <li key={i.check} className="flex gap-2 rounded-md bg-field px-3 py-2">
                <span className={`flex-none font-bold ${STATE[i.state]?.[1] ?? ""}`} aria-hidden>
                  {STATE[i.state]?.[0]}
                </span>
                <span className="min-w-0">
                  <strong>{i.check}</strong> <span className="text-muted">· {i.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {runs.length > 1 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-semibold">Earlier runs</summary>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-muted">
                {runs.slice(1).map((r) => (
                  <li key={r.id}>
                    {when(r.at)} · {r.fixed} fixed · {r.warnings} warning{r.warnings === 1 ? "" : "s"} · {r.errors} error{r.errors === 1 ? "" : "s"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
