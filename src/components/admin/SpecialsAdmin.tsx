"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { closeSpecialAction, createSpecialAction, settleSpecialAction, type SpState } from "@/app/actions/specials";
import { useFormAction } from "@/lib/useFormAction";
import type { Special } from "@/server/specials";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const TEMPLATES = [
  { label: "Player to score 2+", title: "Victor Osimhen to score 2 or more goals this weekend", category: "Football", options: "Yes | 4.50\nNo | 1.15" },
  { label: "Super Eagles to qualify", title: "Super Eagles to qualify for the World Cup", category: "Super Eagles", options: "Yes | 1.60\nNo | 2.20" },
  { label: "BBNaija winner", title: "Who wins Big Brother Naija this season?", category: "Entertainment", options: "Housemate A | 3.00\nHousemate B | 3.50\nHousemate C | 4.00\nAny other | 2.50" },
];

/** Write a special, and settle, void or close the ones running. */
export function SpecialsAdmin({ specials, categories, now, nowMs }: { specials: Special[]; categories: string[]; now: string; nowMs: number }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<SpState>(createSpecialAction);
  const [preset, setPreset] = useState<(typeof TEMPLATES)[number] | null>(null);
  const [msg, setMsg] = useState<SpState>(undefined);
  const [busy, start] = useTransition();
  const [winner, setWinner] = useState<Record<string, string>>({});
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);

  const run = (f: () => Promise<SpState>, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    start(async () => {
      setMsg(await f());
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <span className="self-center text-xs font-semibold text-muted">Quick start:</span>
        {TEMPLATES.map((t) => (
          <button key={t.label} type="button" onClick={() => setPreset(t)} className="h-8 rounded-full border border-line px-3 text-xs font-semibold hover:border-orange hover:text-orange">
            {t.label}
          </button>
        ))}
      </div>
      <form key={preset?.label ?? "blank"} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
        <label className={`${label} sm:col-span-2`}>
          Question
          <input name="title" required maxLength={120} defaultValue={preset?.title} placeholder="Victor Osimhen to score 2 or more goals this weekend" className={input} />
        </label>
        <label className={label}>
          Category
          <select name="category" defaultValue={preset?.category ?? "Football"} className={input}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Betting closes (Nigeria time)
          <input name="closes" type="datetime-local" required min={now} className={input} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Options, one per line as &quot;Option | price&quot;
          <textarea name="options" required rows={5} defaultValue={preset?.options} placeholder={"Yes | 1.80\nNo | 1.95"} className={`${input} h-auto py-2 font-mono`} />
          <span className="font-normal text-muted">2 to 12 options. The prices must keep a margin (the book must be at least 102%), or the special is refused.</span>
        </label>
        <label className={label}>
          Most per bet in ₦ (optional)
          <input name="maxStake" inputMode="decimal" placeholder="e.g. 50000" className={input} />
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={pending} className="h-10 w-full rounded-lg bg-orange px-4 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Saving…" : "Publish special"}
          </button>
        </div>
        {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger sm:col-span-2">{state.error}</p>}
        {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success sm:col-span-2">{state.success}</p>}
      </form>

      {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {specials.length === 0 && <li className="text-sm text-muted">No specials yet.</li>}
        {specials.map((s) => {
          const taking = s.status === "open" && Date.parse(s.closesAt) > nowMs;
          const won = s.options.find((o) => o.key === s.result);
          return (
            <li key={s.id} className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="min-w-0">{s.title}</strong>
                <span className="text-xs text-muted">
                  {s.category} · {taking ? `closes ${when(s.closesAt)}` : s.status === "open" ? "closed, waiting for the result" : s.status === "void" ? "void (refunded)" : `settled: ${won?.label}`} · {s.bets} bets · {naira(s.staked ?? 0)} staked
                  {s.maxStake ? ` · max ${naira(s.maxStake)}` : ""}
                </span>
              </div>
              <span className="text-xs text-body">{s.options.map((o) => `${o.label} ${(o.odds / 100).toFixed(2)}`).join(" · ")}</span>
              {s.status === "open" && (
                <div className="flex flex-wrap items-center gap-2">
                  <select value={winner[s.id] ?? ""} onChange={(e) => setWinner((w) => ({ ...w, [s.id]: e.target.value }))} className={`${input} !h-9 !w-auto`} aria-label="Winning option">
                    <option value="">Winning option…</option>
                    {s.options.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !winner[s.id]}
                    onClick={() => run(() => settleSpecialAction(s.id, winner[s.id]!), `Settle "${s.title}" on "${s.options.find((o) => o.key === winner[s.id])?.label}"? Winners are paid at once and this can't be undone.`)}
                    className="h-9 rounded-lg bg-orange px-3 text-xs font-bold text-white disabled:opacity-50"
                  >
                    Settle
                  </button>
                  {taking && (
                    <button type="button" disabled={busy} onClick={() => run(() => closeSpecialAction(s.id))} className="h-9 rounded-lg border border-line px-3 text-xs font-bold hover:border-orange">
                      Close betting now
                    </button>
                  )}
                  <button type="button" disabled={busy} onClick={() => run(() => settleSpecialAction(s.id, "void"), `Void "${s.title}" and refund every stake?`)} className="h-9 rounded-lg border border-danger px-3 text-xs font-bold text-danger">
                    Void & refund
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
