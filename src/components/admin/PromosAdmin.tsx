"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createPromoAction, stopPromoAction, type PromoState } from "@/app/actions/promotions";
import { useFormAction } from "@/lib/useFormAction";

const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";

type Row = { id: string; title: string; kind: string; line: string; starts: string; ends: string; state: string; paidAt: string | null };
const KIND = {
  acca_x: ["Acca Boost Bonanza", "Multiply the accumulator boost for a while, e.g. ×2 this weekend."],
  cashback: ["Cashback", "A share of each member's net sports losses comes back as a free bet a day after it ends."],
  special: ["League special", "Extra winnings on bets where every pick is in one league, e.g. Champions League +15%."],
} as const;
const TEMPLATES: { label: string; kind: keyof typeof KIND; title: string; banner: string; vals: Record<string, string> }[] = [
  { label: "Weekend double acca boost", kind: "acca_x", title: "Weekend Acca Boost Bonanza", banner: "Double acca boosts all weekend: up to 400% extra winnings!", vals: { mult: "2" } },
  { label: "Cashback Monday", kind: "cashback", title: "Cashback Monday", banner: "Lose on Monday? Get 10% back as a free bet.", vals: { pct: "10", cap: "5000", minStake: "1000" } },
  { label: "Champions League special", kind: "special", title: "Champions League Special", banner: "+15% extra winnings on Champions League bets this week.", vals: { league: "Champions League", bonusPct: "15" } },
];

/** Create promotions (with quick templates) and see or stop the ones scheduled, running and finished. */
export function PromosAdmin({ promos, now }: { promos: Row[]; now: string }) {
  const router = useRouter();
  const [state, onSubmit, pending] = useFormAction<PromoState>(createPromoAction);
  const [kind, setKind] = useState<keyof typeof KIND>("acca_x");
  const [preset, setPreset] = useState<(typeof TEMPLATES)[number] | null>(null);
  const [msg, setMsg] = useState<PromoState>(undefined);
  useEffect(() => {
    if (state?.success) router.refresh();
  }, [state, router]);
  const v = (k: string) => preset?.vals[k] ?? "";

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <span className="self-center text-xs font-semibold text-muted">Quick start:</span>
        {TEMPLATES.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => {
              setPreset(t);
              setKind(t.kind);
            }}
            className="h-8 rounded-full border border-line px-3 text-xs font-semibold hover:border-orange hover:text-orange"
          >
            {t.label}
          </button>
        ))}
      </div>
      <form key={preset?.label ?? "blank"} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Kind
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as keyof typeof KIND)} className={input}>
            {Object.entries(KIND).map(([k, [name]]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
          <span className="font-normal text-muted">{KIND[kind][1]}</span>
        </label>
        <label className={label}>
          Title
          <input name="title" required maxLength={80} defaultValue={preset?.title} placeholder="Weekend Acca Boost Bonanza" className={input} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Banner text members see (optional)
          <input name="banner" maxLength={200} defaultValue={preset?.banner} placeholder="Double acca boosts all weekend!" className={input} />
        </label>
        <label className={label}>
          Starts (Nigeria time)
          <input name="starts" type="datetime-local" required defaultValue={now} className={input} />
        </label>
        <label className={label}>
          Ends (Nigeria time)
          <input name="ends" type="datetime-local" required className={input} />
        </label>
        {kind === "acca_x" && (
          <label className={label}>
            Boost multiplier (2 = double)
            <input name="mult" inputMode="decimal" required defaultValue={v("mult") || "2"} className={input} />
          </label>
        )}
        {kind === "cashback" && (
          <>
            <label className={label}>
              Cashback %
              <input name="pct" inputMode="decimal" required defaultValue={v("pct") || "10"} className={input} />
            </label>
            <label className={label}>
              Most per member (₦)
              <input name="cap" inputMode="decimal" required defaultValue={v("cap") || "5000"} className={input} />
            </label>
            <label className={label}>
              Members must stake at least (₦, optional)
              <input name="minStake" inputMode="decimal" defaultValue={v("minStake")} className={input} />
            </label>
            <label className={label}>
              Only bets in this league (optional)
              <input name="league" defaultValue={v("league")} placeholder="e.g. Premier League" className={input} />
            </label>
          </>
        )}
        {kind === "special" && (
          <>
            <label className={label}>
              League (as shown on the Sports page)
              <input name="league" required defaultValue={v("league")} placeholder="Champions League" className={input} />
            </label>
            <label className={label}>
              Extra winnings %
              <input name="bonusPct" inputMode="decimal" required defaultValue={v("bonusPct") || "15"} className={input} />
            </label>
          </>
        )}
        <div className="flex flex-col gap-2 sm:col-span-2">
          {state?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{state.error}</p>}
          {state?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{state.success}</p>}
          <button type="submit" disabled={pending} className="h-10 w-fit rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {pending ? "Saving…" : "Save promotion"}
          </button>
        </div>
      </form>

      {msg?.error && <p className="m-0 text-sm text-danger">{msg.error}</p>}
      {promos.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {promos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-sm">
              <span className="flex min-w-0 flex-col">
                <strong>
                  {p.title} <span className="text-xs font-normal text-muted">· {KIND[p.kind as keyof typeof KIND]?.[0] ?? p.kind}</span>
                </strong>
                <span className="text-xs text-muted">{p.line}</span>
                <span className="text-xs text-muted">
                  {p.starts} → {p.ends}
                  {p.kind === "cashback" ? (p.paidAt ? " · cashback paid" : " · cashback pays a day after it ends") : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${p.state === "live" ? "bg-success-tint text-success" : p.state === "upcoming" ? "bg-blue/15 text-blue" : "bg-field text-muted"}`}>
                  {p.state === "live" ? "Running" : p.state === "upcoming" ? "Scheduled" : p.state === "stopped" ? "Stopped" : "Ended"}
                </span>
                {(p.state === "live" || p.state === "upcoming") && (
                  <button
                    type="button"
                    className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-danger hover:border-danger"
                    onClick={async () => {
                      if (!window.confirm(`Stop "${p.title}" now?`)) return;
                      setMsg(await stopPromoAction(p.id));
                      router.refresh();
                    }}
                  >
                    Stop
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
