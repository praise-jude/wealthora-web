"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePicksAction, type PredictState } from "@/app/actions/predict";
import { cn } from "@/components/ui/cn";

type Match = { id: string; home: string; away: string; league: string; kickoff: string; result: "home" | "draw" | "away" | null; void: boolean; score: string | null };
const OPTIONS: { key: "home" | "draw" | "away"; label: string }[] = [
  { key: "home", label: "1" },
  { key: "draw", label: "X" },
  { key: "away", label: "2" },
];

/** Pick 1, X or 2 for every match. After the first kick-off the picks are shown read-only, ticked or crossed as results come in. */
export function PredictForm({ roundId, matches, initial, editable, entryFee = "" }: { roundId: string; matches: Match[]; initial: Record<string, string>; editable: boolean; entryFee?: string }) {
  const router = useRouter();
  const [picks, setPicks] = useState<Record<string, string>>(initial);
  const [state, setState] = useState<PredictState>(undefined);
  const [pending, start] = useTransition();
  const done = matches.filter((m) => picks[m.id]).length;
  const entered = Object.keys(initial).length > 0;

  function submit() {
    start(async () => {
      const r = await savePicksAction(roundId, picks);
      setState(r);
      if (r?.success) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {matches.map((m, i) => {
          const mine = picks[m.id];
          const right = m.result && mine === m.result;
          return (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3">
              <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5">
                <span className="text-sm font-bold">
                  <span className="mr-2 text-xs text-muted">{i + 1}.</span>
                  {m.home} <span className="font-normal text-muted">v</span> {m.away}
                </span>
                <span className="text-xs text-muted">
                  {m.league} · {m.kickoff}
                  {m.score && <strong className="ml-2 text-ink">FT {m.score}</strong>}
                  {m.void && <strong className="ml-2 text-ink">Cancelled (no points)</strong>}
                </span>
              </div>
              <div role="radiogroup" aria-label={`${m.home} v ${m.away}`} className="flex gap-1.5">
                {OPTIONS.map((o) => {
                  const on = mine === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      disabled={!editable}
                      onClick={() => setPicks((p) => ({ ...p, [m.id]: o.key }))}
                      className={cn(
                        "h-10 w-12 rounded-md border text-sm font-bold disabled:cursor-default",
                        on
                          ? m.result
                            ? right
                              ? "border-success bg-success text-white"
                              : "border-danger bg-danger text-white"
                            : "border-orange bg-orange text-white"
                          : m.result === o.key
                            ? "border-success text-success"
                            : "border-line bg-field text-ink enabled:hover:border-orange",
                      )}
                    >
                      {o.label}
                    </button>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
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
      {editable && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={pending || done < matches.length} onClick={submit} className="h-11 rounded-full bg-orange px-7 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Saving…" : entered ? "Update my picks" : entryFee ? `Enter for ${entryFee}` : "Submit my picks"}
          </button>
          <span className="text-xs text-muted">
            {done} of {matches.length} picked. {entryFee ? (entered ? "Changing picks is free." : `${entryFee} is taken from your wallet once.`) : "Free to enter."}
          </span>
        </div>
      )}
    </div>
  );
}
