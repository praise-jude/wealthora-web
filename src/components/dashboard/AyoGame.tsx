"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ayoBetAction } from "@/app/actions/games";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, rawPayout } from "@/lib/betting";
import { PLAY_MS } from "@/lib/virtual";
import { AY_SEEDS, ayLabel, ayResultText, type AOutcome, type AResult } from "@/lib/vayo";

type Match = { home: string; away: string; odds: Record<AOutcome, number> };
type Played = { home: string; away: string; result: AResult };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MARKETS: [AOutcome, string][] = [["home", "1"], ["draw", "24–24"], ["away", "2"], ["h2", "1 by 2–6"], ["h8", "1 by 8+"], ["a2", "2 by 2–6"], ["a8", "2 by 8+"]];

/** Seeds captured so far after fraction f of the 45 seconds: both counts climb together to the final score. */
function seedsAt(r: AResult, f: number) {
  const g = Math.min(1, f);
  return { home: Math.round(r.home * g), away: Math.round(r.away * g), done: f >= 1 };
}

/** A row of seeds: one dot for every 4 seeds captured. */
function Seeds({ n, right }: { n: number; right?: boolean }) {
  return (
    <span className={cn("flex min-h-3 flex-wrap gap-0.5", right && "justify-end")} aria-hidden>
      {Array.from({ length: Math.ceil(n / 4) }, (_, i) => (
        <span key={i} className="size-2.5 rounded-full bg-gradient-to-br from-[#d9b98a] to-[#7a5530] shadow-[inset_-1px_-1px_1px_rgba(0,0,0,.35)]" />
      ))}
    </span>
  );
}

export function AyoGame({ round, start, matches, prevStart, played, serverNow, balance, limits }: {
  round: number; start: number; matches: Match[]; prevStart: number; played: Played[]; serverNow: number; balance: number; limits: { minStake: number; maxStake: number; maxPayout: number };
}) {
  const router = useRouter();
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [picked, setPicked] = useState<Record<number, AOutcome>>({});
  const [stake, setStake] = useState("500");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | undefined>();
  const [pending, run] = useTransition();
  const refreshed = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (skew.current === null) skew.current = serverNow - Date.now();
    const t = setInterval(() => setNow(Date.now() + (skew.current ?? 0)), 250);
    return () => clearInterval(t);
  }, [serverNow]);
  useEffect(() => {
    const once = (k: string) => {
      if (refreshed.current.has(k)) return;
      refreshed.current.add(k);
      router.refresh();
    };
    if (now >= start) once(`s${round}`);
    if (now >= prevStart + PLAY_MS + 1_500) once(`d${round}`);
  }, [now, start, prevStart, round, router]);

  const left = Math.max(0, start - now);
  const closed = left < 5_000;
  const f = Math.min(1, Math.max(0, (now - prevStart) / PLAY_MS));
  const legs = Object.entries(picked).map(([i, k]) => ({ match: Number(i), outcome: k, odds: matches[Number(i)]!.odds[k] }));
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;
  const potential = legs.length && stakeKobo > 0 ? rawPayout(stakeKobo, legs.map((l) => l.odds)) : 0;
  const pick = (i: number, k: AOutcome) => setPicked((p) => (p[i] === k ? Object.fromEntries(Object.entries(p).filter(([m]) => Number(m) !== i)) : { ...p, [i]: k }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="overflow-hidden rounded-lg border border-line bg-card" aria-label="Games taking bets">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Ayo table {round % 10_000}</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")}>
              {closed ? "Play!" : `Games start in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {matches.map((m, i) => (
              <li key={i} className="flex flex-col gap-2 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="text-sm font-semibold">
                  🌰 {m.home} <span className="font-normal text-muted">v</span> {m.away}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {MARKETS.map(([k, label]) => (
                    <button key={k} type="button" disabled={closed} onClick={() => pick(i, k)} className={cn("flex h-11 min-w-14 flex-col items-center justify-center rounded-md px-2 text-sm font-bold disabled:opacity-40", picked[i] === k ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}>
                      <span className="text-[10px] font-normal opacity-70">{label}</span>
                      {formatOdds(m.odds[k])}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="overflow-hidden rounded-lg bg-black text-white" aria-label="Games being played">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-gray-400">Ayo table {(round - 1) % 10_000}</span>
            <span className={cn("text-sm font-extrabold", f >= 1 ? "text-gray-400" : "text-danger")}>{f >= 1 ? "Final" : "LIVE"}</span>
          </div>
          {played.length === 0 ? (
            <p className="m-0 px-4 py-6 text-center text-sm text-gray-400">The next games start soon.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {played.map((p, i) => {
                const b = seedsAt(p.result, f);
                return (
                  <li key={i} className="flex flex-col gap-1.5 border-t border-white/10 px-4 py-3 text-sm first:border-t-0">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                      <span className={cn("truncate font-semibold", b.done && p.result.home > p.result.away && "text-success")}>{p.home}</span>
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums">{b.home}–{b.away}</span>
                      <span className={cn("truncate text-right font-semibold", b.done && p.result.away > p.result.home && "text-success")}>{p.away}</span>
                      <Seeds n={b.home} />
                      <span />
                      <Seeds n={b.away} right />
                    </div>
                    {b.done && (
                      <span className="text-xs text-gray-300">
                        {ayResultText(p.result, p)} · all {AY_SEEDS} seeds captured
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4" aria-label="Ayo bet slip">
        <span className="text-base font-bold">Ayo bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap a price to add a pick. New games every 3 minutes.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {legs.map((l) => (
              <li key={l.match} className="flex justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span className="min-w-0">{ayLabel(l.outcome, matches[l.match]!)}</span>
                <strong>{formatOdds(l.odds)}</strong>
              </li>
            ))}
          </ul>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Stake (₦)
          <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        </label>
        {legs.length > 0 && (
          <span className="flex justify-between text-sm">
            <span>Odds {formatOdds(combinedOdds(legs.map((l) => l.odds)))}</span>
            <strong>Pays {naira(potential)}</strong>
          </span>
        )}
        <button
          type="button"
          disabled={pending || closed || !legs.length || stakeKobo < limits.minStake || stakeKobo > limits.maxStake || potential > limits.maxPayout}
          onClick={() => {
            setMsg(undefined);
            run(async () => {
              const r = await ayoBetAction(round, legs, stake);
              setMsg(r);
              if (r.success) setPicked({});
              router.refresh();
            });
          }}
          className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Placing…" : "Place bet"}
        </button>
        {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        <p className="m-0 text-xs text-muted">Each game captures all 48 seeds: most seeds wins, 24–24 is a draw. Real money. Results are computer-simulated. 18+ only.</p>
      </aside>
    </div>
  );
}
