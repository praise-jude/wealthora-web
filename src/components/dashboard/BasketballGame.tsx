"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { basketBetAction } from "@/app/actions/games";
import { cn } from "@/components/ui/cn";
import { combinedOdds, formatOdds, rawPayout } from "@/lib/betting";
import type { BOdds, BResult } from "@/lib/vbasket";
import { PLAY_MS } from "@/lib/virtual";

type Game = { home: string; away: string; line: number; odds: BOdds };
type Played = { home: string; away: string; result: BResult };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const OUT: (keyof BOdds)[] = ["home", "away", "over", "under"];

/** The score after fraction `f` (0–1) of the game: quarters fill in turn, overtime last. */
function scoreAt(r: BResult, f: number): { h: number; a: number; period: string } {
  const periods = r.quarters.length;
  const pos = Math.min(periods, f * periods);
  let h = 0, a = 0;
  r.quarters.forEach(([qh, qa], i) => {
    const part = Math.max(0, Math.min(1, pos - i));
    h += Math.floor(qh * part);
    a += Math.floor(qa * part);
  });
  if (f >= 1) return { h: r.home, a: r.away, period: "Final" };
  const q = Math.floor(pos);
  return { h, a, period: q < 4 ? `Q${q + 1}` : `OT${q - 3}` };
}

export function BasketballGame({ round, tipoff, games, prevTipoff, played, serverNow, balance, limits }: {
  round: number; tipoff: number; games: Game[]; prevTipoff: number; played: Played[]; serverNow: number; balance: number; limits: { minStake: number; maxStake: number; maxPayout: number };
}) {
  const router = useRouter();
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [picked, setPicked] = useState<Record<number, keyof BOdds>>({});
  const [stake, setStake] = useState("500");
  const [watch, setWatch] = useState(0);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | undefined>();
  const [pending, start] = useTransition();
  const refreshed = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (skew.current === null) skew.current = serverNow - Date.now();
    let raf = 0;
    const tick = () => {
      setNow(Date.now() + (skew.current ?? 0));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [serverNow]);
  useEffect(() => {
    const once = (k: string) => {
      if (refreshed.current.has(k)) return;
      refreshed.current.add(k);
      router.refresh();
    };
    if (now >= tipoff) once(`t${round}`);
    if (now >= prevTipoff + PLAY_MS + 1_500) once(`s${round}`);
  }, [now, tipoff, prevTipoff, round, router]);

  const left = Math.max(0, tipoff - now);
  const closed = left < 5_000;
  const legs = Object.entries(picked).map(([i, k]) => ({ match: Number(i), outcome: k, odds: games[Number(i)]!.odds[k] }));
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;
  const potential = legs.length && stakeKobo > 0 ? rawPayout(stakeKobo, legs.map((l) => l.odds)) : 0;
  const f = Math.min(1, Math.max(0, (now - prevTipoff) / PLAY_MS));
  const w = played[watch];
  const live = w ? scoreAt(w.result, f) : null;
  // The ball swings between the hoops; which way depends on who scored last in this stretch of play.
  const ballX = 50 + Math.sin(now / 420) * 34;
  const ballY = 30 + Math.abs(Math.sin(now / 160)) * -12 + 10;

  function place() {
    setMsg(undefined);
    start(async () => {
      const r = await basketBetAction(round, legs, stake);
      setMsg(r);
      if (r.success) setPicked({});
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-label="This round" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Round {round % 10_000} · Virtual League</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")}>
              {closed ? "Tip-off!" : `Tip-off in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {games.map((g, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft px-4 py-3 first:border-t-0">
                <span className="min-w-0 flex-1 basis-48 text-sm font-semibold">
                  {g.home} <span className="font-normal text-muted">v</span> {g.away}
                  <span className="block text-xs font-normal text-muted">Points line {g.line}</span>
                </span>
                <span className="grid grid-cols-4 gap-1.5">
                  {OUT.map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={closed}
                      onClick={() => setPicked((p) => (p[i] === k ? Object.fromEntries(Object.entries(p).filter(([m]) => Number(m) !== i)) : { ...p, [i]: k }))}
                      className={cn("flex h-11 w-14 flex-col items-center justify-center rounded-md text-sm font-bold disabled:opacity-40", picked[i] === k ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}
                    >
                      <span className="text-[10px] font-normal opacity-70">{k === "home" ? "1" : k === "away" ? "2" : k === "over" ? "Over" : "Under"}</span>
                      {formatOdds(g.odds[k])}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Games being played" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Round {(round - 1) % 10_000}</span>
            <span className={cn("text-sm font-extrabold", f >= 1 ? "text-muted" : "text-danger")}>{f >= 1 ? "Final" : `LIVE ${live?.period ?? ""}`}</span>
          </div>
          {w && live && (
            <div className="border-b border-line p-3">
              <div className="mb-2 flex items-center justify-between text-sm font-bold">
                <span className="truncate">{w.home}</span>
                <span className="rounded-md bg-black px-3 py-1 font-extrabold tabular-nums text-white" aria-live="polite">
                  {live.h} – {live.a}
                </span>
                <span className="truncate text-right">{w.away}</span>
              </div>
              <svg viewBox="0 0 100 56" className="block h-auto w-full rounded-lg bg-[#c2702d]" aria-hidden>
                <g fill="none" stroke="#fff" strokeOpacity={0.8} strokeWidth={0.5}>
                  <rect x={1} y={1} width={98} height={54} />
                  <line x1={50} y1={1} x2={50} y2={55} />
                  <circle cx={50} cy={28} r={6} />
                  <path d="M1,8 H12 A20,20 0 0,1 12,48 H1" />
                  <path d="M99,8 H88 A20,20 0 0,0 88,48 H99" />
                  <rect x={1} y={21} width={15} height={14} />
                  <rect x={84} y={21} width={15} height={14} />
                </g>
                <circle cx={5} cy={28} r={1.6} fill="none" stroke="#f97316" strokeWidth={0.6} />
                <circle cx={95} cy={28} r={1.6} fill="none" stroke="#f97316" strokeWidth={0.6} />
                {/* Five players a side, drifting with the play towards the ball. */}
                {[0, 1, 2, 3, 4].flatMap((i) =>
                  (["#f97316", "#2563eb"] as const).map((colour, side) => {
                    const t = now / 700 + i * 1.3 + side * 2.1;
                    const baseX = side ? 60 + (i % 3) * 10 : 20 + (i % 3) * 10, baseY = 12 + i * 8;
                    const x = baseX + (ballX - 50) * 0.45 + Math.sin(t) * 4;
                    const y = baseY + (ballY - 28) * 0.3 + Math.cos(t * 1.3) * 3;
                    return <circle key={`${side}-${i}`} cx={x.toFixed(2)} cy={y.toFixed(2)} r={2} fill={colour} stroke="#000" strokeWidth={0.3} />;
                  }),
                )}
                {f < 1 && <circle cx={ballX.toFixed(2)} cy={ballY.toFixed(2)} r={1.5} fill="#ea580c" stroke="#000" strokeWidth={0.3} />}
              </svg>
            </div>
          )}
          <ul className="m-0 list-none p-0">
            {played.map((p, i) => {
              const s = scoreAt(p.result, f);
              return (
                <li key={i} className="border-t border-line-soft first:border-t-0">
                  <button type="button" onClick={() => setWatch(i)} aria-pressed={watch === i} className={cn("flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm", watch === i ? "bg-orange-tint" : "hover:bg-field")}>
                    <span className="min-w-0 flex-1 truncate text-right">{p.home}</span>
                    <span className="w-20 rounded-md bg-field py-1 text-center font-extrabold tabular-nums">
                      {s.h} – {s.a}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{p.away}</span>
                    <span className="w-14 shrink-0 text-right text-xs font-semibold text-orange">{watch === i ? "Watching" : "Watch"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <aside aria-label="Bet slip" className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <span className="text-base font-bold">Basketball bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {legs.length === 0 ? (
          <p className="m-0 text-sm text-muted">Tap any odds to add a pick. Games tip off every 3 minutes.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {legs.map((l) => {
              const g = games[l.match]!;
              return (
                <li key={l.match} className="flex justify-between gap-2 rounded-md bg-field px-3 py-2">
                  <span className="min-w-0">
                    {l.outcome === "home" ? `${g.home} to win` : l.outcome === "away" ? `${g.away} to win` : `${l.outcome === "over" ? "Over" : "Under"} ${g.line}`}
                    <span className="block truncate text-xs text-muted">
                      {g.home} v {g.away}
                    </span>
                  </span>
                  <strong>{formatOdds(l.odds)}</strong>
                </li>
              );
            })}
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
          onClick={place}
          className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Placing…" : "Place bet"}
        </button>
        {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        <p className="m-0 text-xs text-muted">Real money. Results are computer-simulated. Overtime decides a tied game. 18+ only.</p>
      </aside>
    </div>
  );
}
