"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { boxingBetAction } from "@/app/actions/games";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, rawPayout } from "@/lib/betting";
import { PLAY_MS } from "@/lib/virtual";
import { BX_ROUNDS, bxLabel, bxResultText, type BOutcome, type BResult } from "@/lib/vboxing";

type Match = { home: string; away: string; odds: Record<BOutcome, number> };
type Played = { home: string; away: string; result: BResult };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MARKETS: [BOutcome, string][] = [["home", "1"], ["draw", "X"], ["away", "2"], ["hko", "1 KO"], ["hpts", "1 PTS"], ["ako", "2 KO"], ["apts", "2 PTS"]];

/**
 * Where a bout stands after fraction f of the 45 seconds: the round on now, whether it has ended, and each fighter's energy (the
 * loser drains to nothing at a knockout; on points both finish tired).
 */
function boutAt(r: BResult, f: number) {
  const t = f * BX_ROUNDS; // rounds elapsed on the clock
  const end = r.round; // the round the bout finishes in
  const done = r.method === "KO" ? t >= end : f >= 1;
  const g = Math.min(1, t / end);
  const loserLeft = r.method === "KO" ? 100 - 100 * g : 100 - 55 * g;
  const winnerLeft = 100 - (r.winner === "draw" ? 50 : 30) * g;
  const home = r.winner === "draw" ? winnerLeft : r.winner === "home" ? winnerLeft : loserLeft;
  const away = r.winner === "draw" ? winnerLeft : r.winner === "away" ? winnerLeft : loserLeft;
  return { round: Math.min(end, Math.floor(t) + 1), done, home: Math.round(home), away: Math.round(away) };
}

function Energy({ value, right }: { value: number; right?: boolean }) {
  return (
    <span className={cn("flex h-2.5 w-full overflow-hidden rounded-full bg-white/15", right && "justify-end")}>
      <span className={cn("h-full rounded-full transition-[width] duration-300", value > 50 ? "bg-success" : value > 20 ? "bg-orange" : "bg-danger")} style={{ width: `${value}%` }} />
    </span>
  );
}

export function BoxingGame({ round, start, matches, prevStart, played, serverNow, balance, limits }: {
  round: number; start: number; matches: Match[]; prevStart: number; played: Played[]; serverNow: number; balance: number; limits: { minStake: number; maxStake: number; maxPayout: number };
}) {
  const router = useRouter();
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [picked, setPicked] = useState<Record<number, BOutcome>>({});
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
  const pick = (i: number, k: BOutcome) => setPicked((p) => (p[i] === k ? Object.fromEntries(Object.entries(p).filter(([m]) => Number(m) !== i)) : { ...p, [i]: k }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="overflow-hidden rounded-lg border border-line bg-card" aria-label="Bouts taking bets">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Fight night {round % 10_000}</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")}>
              {closed ? "Ding ding!" : `First bell in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {matches.map((m, i) => (
              <li key={i} className="flex flex-col gap-2 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="text-sm font-semibold">
                  🥊 {m.home} <span className="font-normal text-muted">v</span> {m.away}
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

        <section className="overflow-hidden rounded-lg bg-black text-white" aria-label="Bouts being fought">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-gray-400">Fight night {(round - 1) % 10_000}</span>
            <span className={cn("text-sm font-extrabold", f >= 1 ? "text-gray-400" : "text-danger")}>{f >= 1 ? "Final" : "LIVE"}</span>
          </div>
          {played.length === 0 ? (
            <p className="m-0 px-4 py-6 text-center text-sm text-gray-400">The next fights start at the first bell.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {played.map((p, i) => {
                const b = boutAt(p.result, f);
                return (
                  <li key={i} className="flex flex-col gap-1.5 border-t border-white/10 px-4 py-3 text-sm first:border-t-0">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                      <span className={cn("truncate font-semibold", b.done && p.result.winner === "home" && "text-success")}>{p.home}</span>
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums">{b.done ? (p.result.method === "KO" ? `KO R${p.result.round}` : "PTS") : `R${b.round}`}</span>
                      <span className={cn("truncate text-right font-semibold", b.done && p.result.winner === "away" && "text-success")}>{p.away}</span>
                      <Energy value={b.home} />
                      <span />
                      <Energy value={b.away} right />
                    </div>
                    {b.done && (
                      <span className="text-xs text-gray-300">
                        {bxResultText(p.result, p)}
                        {p.result.method === "PTS" ? ` · cards ${p.result.cards.map(([h, a]) => `${h}-${a}`).join(", ")}` : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4" aria-label="Boxing bet slip">
        <span className="text-base font-bold">Boxing bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap a price to add a pick. New fights every 3 minutes.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {legs.map((l) => (
              <li key={l.match} className="flex justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span className="min-w-0">{bxLabel(l.outcome, matches[l.match]!)}</span>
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
              const r = await boxingBetAction(round, legs, stake);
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
        <p className="m-0 text-xs text-muted">Six-round bouts. KO = won by knockout, PTS = won on the judges&apos; cards. Real money. Results are computer-simulated. 18+ only.</p>
      </aside>
    </div>
  );
}
