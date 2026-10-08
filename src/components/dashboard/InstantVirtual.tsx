"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { instantPlayAction } from "@/app/actions/games";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, rawPayout } from "@/lib/betting";
import { VMARKETS, vPickLabel, type VOdds, type VResult } from "@/lib/virtual";

type Match = { home: string; away: string; odds: VOdds };
type Played = { results: VResult[]; won: boolean; payout: number; ref: string; marks: Record<number, boolean> };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** How long the 90 minutes take on screen. */
const SHOW_MS = 15_000;

/** Instant Virtual Football: pick from your own board of 8 matches, press Play, and watch all 90 minutes in 15 seconds. */
export function InstantVirtual({ board, matches, balance, limits }: { board: number; matches: Match[]; balance: number; limits: { minStake: number; maxStake: number; maxPayout: number } }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<number, keyof VOdds>>({});
  const [stake, setStake] = useState("200");
  const [error, setError] = useState<string | null>(null);
  const [played, setPlayed] = useState<Played | null>(null);
  const [wallet, setWallet] = useState(balance);
  const [started, setStarted] = useState(0);
  const [now, setNow] = useState(0);
  const [pending, run] = useTransition();

  useEffect(() => {
    if (!started) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [started]);

  const minute = played && started ? Math.min(90, Math.floor(((now - started) / SHOW_MS) * 90)) : 0;
  const over = Boolean(played) && minute >= 90;
  const legs = Object.entries(picked).map(([i, k]) => ({ match: Number(i), outcome: k, odds: matches[Number(i)]!.odds[k] }));
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;
  const potential = legs.length && stakeKobo > 0 ? rawPayout(stakeKobo, legs.map((l) => l.odds)) : 0;
  const locked = Boolean(played);
  const pick = (i: number, k: keyof VOdds) =>
    !locked && setPicked((p) => (p[i] === k ? Object.fromEntries(Object.entries(p).filter(([m]) => Number(m) !== i)) : { ...p, [i]: k }));

  function play() {
    setError(null);
    run(async () => {
      const r = await instantPlayAction(board, legs, stake);
      if (!r.ok) {
        setError(r.error);
        if (/already been played/.test(r.error)) router.refresh();
        return;
      }
      setPlayed({ results: r.results, won: r.won, payout: r.payout, ref: r.ref, marks: Object.fromEntries(r.picks.map((p) => [p.match, p.won])) });
      setWallet(r.balance);
      setStarted(Date.now());
      setNow(Date.now());
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <section className="overflow-hidden rounded-lg border border-line bg-card" aria-label="Your board">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
          <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Instant board #{board % 100_000}</span>
          <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", played ? (over ? "bg-field text-muted" : "bg-danger-tint text-danger") : "bg-orange text-white")}>
            {played ? (over ? "Full time" : `LIVE ${minute}'`) : "Ready when you are"}
          </span>
        </div>
        <ul className="m-0 list-none p-0">
          {matches.map((m, i) => {
            const res = played?.results[i];
            const h = res ? res.goals.filter((g) => g.side === "home" && g.minute <= minute).length : null;
            const a = res ? res.goals.filter((g) => g.side === "away" && g.minute <= minute).length : null;
            const mark = over && picked[i] !== undefined ? played!.marks[i] : undefined;
            return (
              <li key={i} className="flex flex-col gap-2 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span className="min-w-0 truncate">
                    ⚽ {m.home} <span className="font-normal text-muted">v</span> {m.away}
                  </span>
                  {res && (
                    <span className={cn("rounded-md px-2 py-0.5 font-mono font-extrabold tabular-nums", mark === true ? "bg-success-tint text-success" : mark === false ? "bg-danger-tint text-danger" : "bg-field")}>
                      {h}–{a}
                    </span>
                  )}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {VMARKETS.flatMap((mk) => mk.outcomes).map((o) => (
                    <button
                      key={o.key}
                      type="button"
                      disabled={locked}
                      onClick={() => pick(i, o.key)}
                      className={cn("flex h-11 min-w-14 flex-col items-center justify-center rounded-md px-2 text-sm font-bold disabled:cursor-default", picked[i] === o.key ? "bg-orange text-white" : "bg-field hover:bg-orange-tint", locked && picked[i] !== o.key && "opacity-50")}
                    >
                      <span className="text-[10px] font-normal opacity-70">{o.key === "over" ? "Over 2.5" : o.key === "under" ? "Under 2.5" : o.label}</span>
                      {formatOdds(m.odds[o.key])}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4" aria-label="Instant bet slip">
        <span className="text-base font-bold">Instant slip</span>
        <span className="text-xs text-muted">Wallet {naira(wallet)}</span>
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap a price to add a pick. Then press Play: all 8 matches are played straight away.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {legs.map((l) => (
              <li key={l.match} className="flex justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span className="min-w-0">{vPickLabel(l.outcome, matches[l.match]!)}</span>
                <strong>{formatOdds(l.odds)}</strong>
              </li>
            ))}
          </ul>
        )}
        {!played && (
          <>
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
              disabled={pending || !legs.length || stakeKobo < limits.minStake || stakeKobo > limits.maxStake || potential > limits.maxPayout}
              onClick={play}
              className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60"
            >
              {pending ? "Kicking off…" : "▶ Play now"}
            </button>
          </>
        )}
        {error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{error}</p>}
        {over && played && (
          <p className={cn("m-0 rounded-md px-3 py-2 text-sm font-semibold", played.won ? "bg-success-tint text-success" : "bg-danger-tint text-danger")}>
            {played.won ? `You won ${naira(played.payout)}! It's in your wallet.` : "Not this time."} <span className="font-normal">Ticket {played.ref}.</span>
          </p>
        )}
        {over && (
          <button
            type="button"
            onClick={() => {
              setPlayed(null);
              setPicked({});
              setStarted(0);
              router.refresh();
            }}
            className="h-11 rounded-xl border border-orange text-sm font-bold text-orange hover:bg-orange-tint"
          >
            New board
          </button>
        )}
        <p className="m-0 text-xs text-muted">Your own board, played the moment you press Play. Real money. Results are computer-simulated. 18+ only.</p>
      </aside>
    </div>
  );
}
