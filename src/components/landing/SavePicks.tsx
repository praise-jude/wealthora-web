"use client";

import { useState, useTransition } from "react";
import { FaListCheck } from "react-icons/fa6";
import { saveMyPicks } from "@/app/actions/picks";
import type { UserPick } from "@/server/picks";

export type PickOption = { market: string; outcome: string; label: string; chance: number };

/**
 * "Save my prediction" on a match page: a member ticks the outcomes they agree with and keeps them, free, until kick-off. Nothing
 * here is a bet and no money moves — it only builds the record shown under Dashboard → My predictions.
 */
export function SavePicks({ fixtureId, options, mine, locked }: { fixtureId: string; options: PickOption[]; mine: string[]; locked: boolean }) {
  const [picked, setPicked] = useState<string[]>(mine);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const toggle = (key: string) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  const save = () =>
    run(async () => {
      setMsg(null);
      const picks: UserPick[] = picked
        .map((key) => options.find((o) => `${o.market}:${o.outcome}` === key))
        .filter((o): o is PickOption => Boolean(o))
        .map((o) => ({ market: o.market, outcome: o.outcome, label: o.label, chance: o.chance }));
      const r = await saveMyPicks(fixtureId, picks);
      setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
    });

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-6">
      <h2 className="m-0 flex items-center gap-2 text-xl font-extrabold">
        <FaListCheck aria-hidden className="text-orange" /> Save my prediction
      </h2>
      <p className="m-0 text-sm text-body">
        Tick the outcomes you agree with to keep your own record. This is not a bet and no money is involved — it is just counted under
        My predictions.
      </p>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const key = `${o.market}:${o.outcome}`;
          const on = picked.includes(key);
          return (
            <button
              key={key}
              type="button"
              disabled={locked}
              onClick={() => toggle(key)}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-60 ${on ? "border-orange bg-orange-tint text-orange" : "border-line hover:border-orange"}`}
            >
              {o.label} <span className="tabular-nums opacity-70">{Math.round(o.chance * 100)}%</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={locked || pending || picked.length === 0}
          onClick={save}
          className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Saving…" : picked.length ? `Save ${picked.length} pick${picked.length === 1 ? "" : "s"}` : "Save my prediction"}
        </button>
        {locked && <span className="text-xs text-muted">This match has kicked off, so picks are locked.</span>}
        {msg && <span className={`text-xs font-semibold ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
      </div>
    </div>
  );
}
