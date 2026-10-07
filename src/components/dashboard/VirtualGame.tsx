"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaXmark } from "react-icons/fa6";
import { placeVirtualBetAction, type VirtualState } from "@/app/actions/virtual";
import { MatchPitch } from "@/components/dashboard/MatchPitch";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, K, rawPayout, type BetLimits } from "@/lib/betting";
import { formatMoney } from "@/lib/format";
import { PLAY_MS, VMARKETS, vPickLabel, type VOdds, type VResult } from "@/lib/virtual";

type Match = { home: string; away: string; odds: VOdds };
type Played = { home: string; away: string; result: VResult };

const money = (kobo: number) => formatMoney(kobo / K, "NGN", 2);
const QUICK = [200, 500, 1000, 2000];

/**
 * Virtual Football: the round taking bets (countdown, odds, slip) and the round being played (goals appear minute by minute over
 * 45 seconds). Times come from the server clock, so every visitor sees the same countdown.
 */
export function VirtualGame({
  round, kickoff, matches, prevKickoff, played, serverNow, balance, real, limits, placeAction = placeVirtualBetAction, title = "Virtual League",
}: {
  round: number; kickoff: number; matches: Match[]; prevKickoff: number; played: Played[]; serverNow: number; balance: number; real: boolean; limits: BetLimits;
  /** Where the slip is sent (Virtual Football by default; the Nations Cup passes its own). */
  placeAction?: typeof placeVirtualBetAction;
  title?: string;
}) {
  const router = useRouter();
  const [offset] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);
  const [picked, setPicked] = useState<Record<number, keyof VOdds>>({});
  const [stake, setStake] = useState("500");
  const [result, setResult] = useState<VirtualState>(undefined);
  const [pending, start] = useTransition();
  // The match shown on the pitch (from the round being played).
  const [watch, setWatch] = useState(0);
  const refreshed = useRef<Set<string>>(new Set());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), 500);
    return () => clearInterval(t);
  }, [offset]);

  // Load the next round at kick-off, and settle bets once the matches being played have finished.
  useEffect(() => {
    const once = (key: string) => {
      if (refreshed.current.has(key)) return;
      refreshed.current.add(key);
      router.refresh();
    };
    if (now >= kickoff) once(`k${round}`);
    if (now >= prevKickoff + PLAY_MS + 1_000) once(`s${round}`);
  }, [now, kickoff, prevKickoff, round, router]);

  const left = Math.max(0, kickoff - now);
  const closed = left < 5_000;
  const legs = Object.entries(picked).map(([i, k]) => ({ match: Number(i), outcome: k, odds: matches[Number(i)]!.odds[k] }));
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * K) || 0;
  const odds = legs.map((l) => l.odds);
  const potential = legs.length && stakeKobo > 0 ? rawPayout(stakeKobo, odds) : 0;
  const stakeOk = stakeKobo >= limits.minStake && stakeKobo <= limits.maxStake && stakeKobo <= balance;
  const tooBig = potential > limits.maxPayout;

  // Previous round, played over PLAY_MS as 90 minutes.
  const minute = Math.min(90, Math.max(0, Math.floor(((now - prevKickoff) / PLAY_MS) * 90)));
  const finished = now >= prevKickoff + PLAY_MS;

  function toggle(i: number, k: keyof VOdds) {
    setResult(undefined);
    setPicked((p) => {
      const next = { ...p };
      if (next[i] === k) delete next[i];
      else next[i] = k;
      return next;
    });
  }

  function place() {
    start(async () => {
      const r = await placeAction(round, legs, stake);
      setResult(r);
      if (r?.success) setPicked({});
      router.refresh();
    });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-5">
        <section aria-label="Next round" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">{title === "Virtual League" ? `Round ${round % 10000} · Virtual League` : title}</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")} aria-live="polite">
              {closed ? "Kick-off!" : `Kick-off in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {matches.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="min-w-0 flex-1 basis-48 text-sm font-bold">
                  {m.home} <span className="font-normal text-muted">v</span> {m.away}
                </span>
                <div className="flex flex-wrap gap-3">
                  {VMARKETS.map((mk) => (
                    <div key={mk.key} role="group" aria-label={`${mk.label}, ${m.home} v ${m.away}`} className="flex gap-1">
                      {mk.outcomes.map((o) => {
                        const on = picked[i] === o.key;
                        return (
                          <button
                            key={o.key}
                            type="button"
                            disabled={closed}
                            aria-pressed={on}
                            aria-label={`${vPickLabel(o.key, m)} at ${formatOdds(m.odds[o.key])}`}
                            onClick={() => toggle(i, o.key)}
                            className={cn(
                              "flex h-11 min-w-14 flex-col items-center justify-center rounded-md border px-1.5 text-[11px] leading-tight disabled:opacity-40",
                              on ? "border-orange bg-orange text-white" : "border-line bg-field text-ink hover:border-orange",
                            )}
                          >
                            <span className={on ? "text-white/85" : "text-muted"}>{o.label}</span>
                            <span className="text-sm font-bold tabular-nums">{formatOdds(m.odds[o.key])}</span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Last round" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Round {(round - 1) % 10000}</span>
            <span className={cn("text-sm font-extrabold tabular-nums", finished ? "text-muted" : "text-danger")}>{finished ? "Full time" : `LIVE ${minute}'`}</span>
          </div>
          {played[watch] && (
            <div className="border-b border-line p-3">
              <MatchPitch key={`${round}-${watch}`} home={played[watch].home} away={played[watch].away} result={played[watch].result} kickoff={prevKickoff} serverNow={serverNow} />
            </div>
          )}
          <ul className="m-0 list-none p-0">
            {played.map((p, i) => {
              const goals = finished ? p.result.goals : p.result.goals.filter((g) => g.minute <= minute);
              const h = goals.filter((g) => g.side === "home").length;
              const a = goals.filter((g) => g.side === "away").length;
              return (
                <li key={i} className="border-t border-line-soft first:border-t-0">
                  <button
                    type="button"
                    onClick={() => setWatch(i)}
                    aria-pressed={watch === i}
                    className={cn("flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm", watch === i ? "bg-orange-tint" : "hover:bg-field")}
                  >
                    <span className="min-w-0 flex-1 truncate text-right">{p.home}</span>
                    <span className="w-16 rounded-md bg-field py-1 text-center font-extrabold tabular-nums">
                      {h} – {a}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{p.away}</span>
                    <span className="w-12 shrink-0 text-right text-xs font-semibold text-orange">{watch === i ? "Watching" : "Watch"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <aside aria-label="Bet slip" className="flex flex-col gap-4 rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <div className="flex items-baseline justify-between">
          <h2 className="m-0 text-base font-bold">Virtual bet slip</h2>
          <span className="text-xs text-muted">{legs.length === 0 ? "Empty" : legs.length === 1 ? "Single" : `Accumulator · ${legs.length}`}</span>
        </div>
        {result?.error && (
          <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
            {result.error}
          </p>
        )}
        {result?.success && (
          <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
            {result.success}
          </p>
        )}
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap any odds to add a pick. Matches kick off every 3 minutes.</p>
        ) : (
          <>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {legs.map((l) => (
                <li key={l.match} className="flex items-start gap-3 rounded-md bg-field p-3">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-sm font-semibold">{vPickLabel(l.outcome, matches[l.match]!)}</span>
                    <span className="truncate text-xs text-muted">
                      {matches[l.match]!.home} v {matches[l.match]!.away}
                    </span>
                  </span>
                  <span className="text-sm font-bold tabular-nums">{formatOdds(l.odds)}</span>
                  <button type="button" aria-label="Remove pick" onClick={() => toggle(l.match, l.outcome)} className="grid size-6 place-items-center text-muted hover:text-danger">
                    <FaXmark aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              {real ? "Stake (₦)" : "Stake (demo ₦)"}
              <input inputMode="decimal" value={stake} onChange={(e) => setStake(e.target.value)} className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK.filter((q) => q * K >= limits.minStake && q * K <= limits.maxStake).map((q) => (
                <button key={q} type="button" onClick={() => setStake(String(q))} className="h-8 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange">
                  {formatMoney(q)}
                </button>
              ))}
            </div>
            <dl className="m-0 flex flex-col gap-2 border-t border-line pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Total odds</dt>
                <dd className="m-0 font-bold tabular-nums">{formatOdds(combinedOdds(odds))}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Pays if it wins</dt>
                <dd className="m-0 font-extrabold tabular-nums">{potential ? money(potential) : "—"}</dd>
              </div>
            </dl>
            {tooBig && <p className="m-0 text-xs text-danger">This would pay more than the {formatMoney(limits.maxPayout / K)} limit.</p>}
            {!stakeOk && <p className="m-0 text-xs text-muted">{stakeKobo > balance ? "That is more than your balance." : `Stake between ${formatMoney(limits.minStake / K)} and ${formatMoney(limits.maxStake / K)}.`}</p>}
            <button type="button" disabled={pending || closed || !stakeOk || tooBig} onClick={place} className="h-11 rounded-lg bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
              {pending ? "Placing…" : closed ? "Betting closed for this round" : "Place bet"}
            </button>
          </>
        )}
        <p className="m-0 border-t border-line pt-3 text-xs leading-relaxed text-muted">
          {real ? "Wallet" : "Demo"} balance: <strong className="text-ink">{money(balance)}</strong>
          {real ? ". Stakes are real money. 18+ only. Bet only what you can afford to lose." : ". Play money for fun: it can't be withdrawn."} Results are computer-simulated.
        </p>
      </aside>
    </div>
  );
}
