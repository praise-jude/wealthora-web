"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { tennisBetAction } from "@/app/actions/games";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, rawPayout } from "@/lib/betting";
import { PLAY_MS } from "@/lib/virtual";
import { tnLabel, type TOutcome, type TResult } from "@/lib/vtennis";

type Match = { home: string; away: string; odds: Record<TOutcome, number> };
type Played = { home: string; away: string; result: TResult };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const SETS: TOutcome[] = ["s20", "s21", "s12", "s02"];

/** Games shown so far: sets fill in turn over the 45 seconds of play. */
function scoreAt(r: TResult, f: number) {
  const n = r.sets.length;
  const pos = Math.min(n, f * n);
  return r.sets.map(([h, a], i) => {
    const part = Math.max(0, Math.min(1, pos - i));
    return [Math.floor(h * part), Math.floor(a * part)] as [number, number];
  }).filter((_, i) => i < Math.ceil(pos) || f >= 1);
}

export function TennisGame({ round, start, matches, prevStart, played, serverNow, balance, limits }: {
  round: number; start: number; matches: Match[]; prevStart: number; played: Played[]; serverNow: number; balance: number; limits: { minStake: number; maxStake: number; maxPayout: number };
}) {
  const router = useRouter();
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [picked, setPicked] = useState<Record<number, TOutcome>>({});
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
  const pick = (i: number, k: TOutcome) => setPicked((p) => (p[i] === k ? Object.fromEntries(Object.entries(p).filter(([m]) => Number(m) !== i)) : { ...p, [i]: k }));
  const btn = (i: number, k: TOutcome, label: string) => (
    <button key={k} type="button" disabled={closed} onClick={() => pick(i, k)} className={cn("flex h-11 min-w-14 flex-col items-center justify-center rounded-md px-2 text-sm font-bold disabled:opacity-40", picked[i] === k ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}>
      <span className="text-[10px] font-normal opacity-70">{label}</span>
      {formatOdds(matches[i]!.odds[k])}
    </button>
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="overflow-hidden rounded-lg border border-line bg-card" aria-label="Matches taking bets">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Round {round % 10_000} · Virtual Tour</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")}>
              {closed ? "Play!" : `Starts in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {matches.map((m, i) => (
              <li key={i} className="flex flex-col gap-2 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="text-sm font-semibold">
                  🎾 {m.home} <span className="font-normal text-muted">v</span> {m.away}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {btn(i, "home", "1")}
                  {btn(i, "away", "2")}
                  <span className="mx-1 self-center text-xs text-muted">Sets</span>
                  {SETS.map((k) => btn(i, k, `${k[1]}–${k[2]}`))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="overflow-hidden rounded-lg border border-line bg-card" aria-label="Matches being played">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Round {(round - 1) % 10_000}</span>
            <span className={cn("text-sm font-extrabold", f >= 1 ? "text-muted" : "text-danger")}>{f >= 1 ? "Final" : "LIVE"}</span>
          </div>
          <ul className="m-0 list-none p-0">
            {played.map((p, i) => {
              const sets = scoreAt(p.result, f);
              const won = f >= 1 ? (p.result.home > p.result.away ? "home" : "away") : null;
              return (
                <li key={i} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-t border-line-soft px-4 py-2.5 text-sm first:border-t-0">
                  {(["home", "away"] as const).map((side, k) => (
                    <div key={side} className="contents">
                      <span className={cn("truncate", won === side && "font-extrabold text-success")}>{side === "home" ? p.home : p.away}</span>
                      <span className="flex gap-1.5 font-mono font-bold tabular-nums">
                        {sets.map((s, j) => (
                          <span key={j} className="w-5 text-center">
                            {s[k]}
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4" aria-label="Tennis bet slip">
        <span className="text-base font-bold">Tennis bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap a price to add a pick. New matches every 3 minutes.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {legs.map((l) => (
              <li key={l.match} className="flex justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span className="min-w-0">{tnLabel(l.outcome, matches[l.match]!)}</span>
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
              const r = await tennisBetAction(round, legs, stake);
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
        <p className="m-0 text-xs text-muted">Best of three sets. Real money. Results are computer-simulated. 18+ only.</p>
      </aside>
    </div>
  );
}
