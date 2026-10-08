"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { specialBetAction, type SpState } from "@/app/actions/specials";
import { cn } from "@/components/ui/cn";
import { formatOdds } from "@/lib/betting";
import type { Special } from "@/server/specials";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const closes = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Every open special as a card of prices, and a slip for the one picked. */
export function SpecialsBoard({ specials, balance, limits }: { specials: Special[]; balance: number; limits: { minStake: number; maxStake: number } }) {
  const router = useRouter();
  const [cat, setCat] = useState("All");
  const [pick, setPick] = useState<{ id: string; key: string } | null>(null);
  const [stake, setStake] = useState("500");
  const [msg, setMsg] = useState<SpState>(undefined);
  const [pending, start] = useTransition();
  const cats = ["All", ...new Set(specials.map((s) => s.category))];
  const shown = specials.filter((s) => cat === "All" || s.category === cat);
  const sp = pick ? specials.find((s) => s.id === pick.id) : undefined;
  const opt = sp?.options.find((o) => o.key === pick?.key);
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;
  const max = Math.min(limits.maxStake, sp?.maxStake ?? Infinity);

  function place() {
    if (!sp || !opt) return;
    setMsg(undefined);
    start(async () => {
      const r = await specialBetAction(sp.id, opt.key, opt.odds, stake);
      setMsg(r);
      if (r?.success) setPick(null);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Categories">
          {cats.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)} className={cn("h-8 rounded-full border px-3 text-xs font-bold", cat === c ? "border-orange bg-orange text-white" : "border-line hover:border-orange")}>
              {c}
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="m-0 rounded-lg border border-line bg-card p-5 text-sm text-muted">No specials are open right now. New ones are added before big matches and events.</p>}
        {shown.map((s) => (
          <section key={s.id} aria-label={s.title} className="overflow-hidden rounded-lg border border-line bg-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
              <span className="min-w-0 text-[15px] font-bold">{s.title}</span>
              <span className="text-xs text-muted">
                {s.category} · closes {closes(s.closesAt)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
              {s.options.map((o) => {
                const on = pick?.id === s.id && pick.key === o.key;
                return (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => setPick(on ? null : { id: s.id, key: o.key })}
                    className={cn("flex min-h-11 items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm font-semibold", on ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}
                  >
                    <span className="min-w-0">{o.label}</span>
                    <strong className="shrink-0 tabular-nums">{formatOdds(o.odds)}</strong>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <aside aria-label="Specials bet slip" className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <span className="text-base font-bold">Bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {sp && opt ? (
          <p className="m-0 flex flex-col gap-1 rounded-md bg-field px-3 py-2 text-sm">
            <span className="text-xs text-muted">{sp.title}</span>
            <span className="flex justify-between gap-2 font-semibold">
              {opt.label}
              <strong>{formatOdds(opt.odds)}</strong>
            </span>
          </p>
        ) : (
          <p className="m-0 text-sm text-muted">Tap a price to add it here.</p>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(max / 100).toLocaleString("en-US")})
          <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        </label>
        {opt && stakeKobo > 0 && (
          <span className="text-sm">
            Pays <strong>{naira(Math.floor((stakeKobo * opt.odds) / 100))}</strong>
          </span>
        )}
        <button type="button" disabled={pending || !opt || stakeKobo < limits.minStake || stakeKobo > max} onClick={place} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Placing…" : "Place bet"}
        </button>
        {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        <p className="m-0 text-xs text-muted">Real money. Specials are settled by our trading team once the result is official. A special that is called off refunds every stake. 18+ only.</p>
      </aside>
    </div>
  );
}
