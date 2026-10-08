"use client";

import { cn } from "@/components/ui/cn";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FaPlane, FaRocket, FaBus } from "react-icons/fa6";
import { crashBetAction, crashCashOutAction, crashPoll, type CrashActionState } from "@/app/actions/crash";
import { formatX, GROWTH, msToReach, multiplierAt } from "@/lib/crash";
import type { CrashState } from "@/server/crash";

type Poll = CrashState & { balance: number };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const W = 600, H = 260;

/** The flight path up to multiplier x, scaled so the latest point sits at the top right. Returns the line and the area under it. */
function curve(x: number): { line: string; area: string } {
  const reach = msToReach(x);
  const tMax = Math.max(reach, 3_000);
  const smooth = (t: number) => 100 * Math.exp((GROWTH * t) / 1000);
  const yMax = Math.max(x, smooth(3_000));
  const pts: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (reach * i) / 48;
    pts.push([(t / tMax) * (W - 30), H - ((Math.min(smooth(t), x) - 100) / (yMax - 100)) * (H - 30)]);
  }
  const line = `M${pts.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" L")}`;
  return { line, area: `${line} L${pts[pts.length - 1]![0].toFixed(1)},${H} L0,${H} Z` };
}

export function RocketGame({ initial, minStake, maxStake, game = "rocket" }: { initial: Poll; minStake: number; maxStake: number; game?: "rocket" | "jet" | "danfo" }) {
  const [s, setS] = useState<Poll>(initial);
  // Server clock minus browser clock, measured on each poll; the first frame uses the server's time as rendered.
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(initial.serverNow);
  const [stake, setStake] = useState(String(Math.max(minStake / 100, 100)));
  const [auto, setAuto] = useState("");
  const [last, setLast] = useState<{ round: number; state: CrashActionState }>({ round: 0, state: undefined });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const t0 = Date.now();
    const p = await crashPoll(game).catch(() => null);
    if (!p) return;
    skew.current = p.serverNow - (t0 + Date.now()) / 2;
    setS(p);
  }, [game]);

  useEffect(() => {
    const id = setInterval(refresh, 1_000);
    return () => clearInterval(id);
  }, [refresh]);
  useEffect(() => {
    let raf = 0;
    if (skew.current === null) skew.current = initial.serverNow - Date.now();
    const tick = () => {
      setNow(Date.now() + (skew.current ?? 0));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [initial.serverNow]);

  const r = s.round;
  const router = useRouter();
  // After each crash, refresh the bet list below.
  useEffect(() => {
    if (r.phase === "crashed") router.refresh();
  }, [r.n, r.phase, router]);
  const flying = r.phase !== "crashed" && now >= r.startsAt;
  const x = r.phase === "crashed" ? (r.crash ?? 100) : flying ? multiplierAt(now - r.startsAt) : 100;
  const bet = s.myBet;
  const open = bet?.status === "open";
  // A message belongs to its round and goes once that round has crashed.
  const msg = last.round === r.n && r.phase !== "crashed" ? last.state : undefined;
  const countdown = Math.max(0, Math.ceil((r.startsAt - now) / 1000));

  async function run(fn: () => Promise<CrashActionState>) {
    setBusy(true);
    const round = s.round.n;
    setLast({ round, state: await fn() });
    setBusy(false);
    refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-3 rounded-2xl bg-black p-4 text-white">
        <div className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Last crash points">
          {s.history.map((h, i) => (
            <span key={i} className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${h >= 1000 ? "bg-orange text-white" : h >= 200 ? "bg-success-tint text-success" : "bg-white/10 text-gray-300"}`}>
              {formatX(h)}
            </span>
          ))}
        </div>
        <div className={cn("relative overflow-hidden rounded-xl", game === "danfo" ? "bg-[#1f1f1f]" : "bg-linear-to-b from-[#101a33] to-black")}>
          {game === "danfo" && (
            // A Lagos road: yellow kerbs and moving lane markings while the danfo is on the move.
            <div className="pointer-events-none absolute inset-0" aria-hidden>
              <div className="absolute inset-x-0 top-0 h-2 bg-[repeating-linear-gradient(90deg,#ffcc00_0_24px,#111_24px_48px)]" />
              <div className="absolute inset-x-0 bottom-0 h-2 bg-[repeating-linear-gradient(90deg,#ffcc00_0_24px,#111_24px_48px)]" />
              <div className={cn("absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-[repeating-linear-gradient(90deg,#fff8_0_40px,transparent_40px_80px)] bg-[length:80px_4px]", flying && "motion-safe:animate-[road_0.6s_linear_infinite]")} />
            </div>
          )}
          <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" aria-hidden>
            {(flying || r.phase === "crashed") && x > 100 && (
              <>
                <path d={curve(x).area} className={r.phase === "crashed" ? "fill-danger/15" : "fill-orange/20"} />
                <path d={curve(x).line} fill="none" strokeWidth={4} strokeLinecap="round" className={r.phase === "crashed" ? "stroke-danger" : "stroke-orange"} />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center" aria-live="polite">
            {r.phase === "crashed" ? (
              <>
                <span className="text-sm font-bold tracking-widest text-danger">{game === "danfo" ? "LASTMA STOPPED IT!" : "FLEW AWAY"}</span>
                <span className="text-5xl font-extrabold tabular-nums text-danger">{formatX(r.crash ?? 100)}</span>
              </>
            ) : flying ? (
              <>
                {game === "jet" ? <FaPlane aria-hidden className="-rotate-12 text-3xl text-sky-400" /> : game === "danfo" ? <FaBus aria-hidden className="text-3xl text-[#ffcc00]" /> : <FaRocket aria-hidden className="text-3xl text-orange" />}
                <span className="text-5xl font-extrabold tabular-nums">{formatX(x)}</span>
              </>
            ) : (
              <>
                <span className="text-sm font-bold tracking-widest text-gray-300">NEXT ROUND IN</span>
                <span className="text-5xl font-extrabold tabular-nums">{countdown}s</span>
                <span className="text-xs text-gray-400">Place your bet now</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
        <span className="text-sm text-muted">
          Wallet <strong className="text-ink">{naira(s.balance)}</strong>
        </span>
        {open && flying ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => run(() => crashCashOutAction(game))}
            className="flex h-16 flex-col items-center justify-center rounded-xl bg-orange text-white hover:bg-blue disabled:opacity-60"
          >
            <span className="text-lg font-extrabold">Cash out</span>
            <span className="text-sm font-semibold tabular-nums">{naira(Math.floor((bet!.stake * (bet!.auto && x >= bet!.auto ? bet!.auto : x)) / 100))}</span>
          </button>
        ) : bet && bet.status !== "open" ? (
          <p className={`m-0 rounded-lg px-3 py-3 text-center text-sm font-bold ${bet.status === "won" ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>
            {bet.status === "won" ? `Cashed out at ${formatX(bet.cashout ?? 0)}: won ${naira(bet.payout ?? 0)}` : `Lost ${naira(bet.stake)}`}
          </p>
        ) : open ? (
          <p className="m-0 rounded-lg bg-field px-3 py-3 text-center text-sm">
            Bet {naira(bet!.stake)} placed{bet!.auto ? `, auto cash-out ${formatX(bet!.auto)}` : ""}. Waiting for take-off…
          </p>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => crashBetAction(stake, auto, game));
            }}
          >
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Stake (₦{(minStake / 100).toLocaleString("en-US")} to ₦{(maxStake / 100).toLocaleString("en-US")})
              <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className={input} />
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[100, 500, 1000, 5000].map((v) => (
                <button key={v} type="button" onClick={() => setStake(String(v))} className="h-8 rounded-md border border-line text-xs font-semibold hover:border-orange">
                  ₦{v.toLocaleString("en-US")}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Auto cash-out at (optional)
              <input value={auto} onChange={(e) => setAuto(e.target.value)} inputMode="decimal" placeholder="e.g. 2.00" className={input} />
            </label>
            <button type="submit" disabled={busy || r.phase !== "betting" || countdown < 1} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
              {r.phase === "betting" && countdown >= 1 ? "Place bet" : "Wait for the next round"}
            </button>
          </form>
        )}
        {msg?.error && (
          <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">
            {msg.error}
          </p>
        )}
        {msg?.success && (
          <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">
            {msg.success}
          </p>
        )}
        <p className="m-0 text-xs leading-relaxed text-muted">
          {game === "danfo"
            ? "Jump off (cash out) before LASTMA stops the danfo to win your stake times the multiplier. If it's stopped first, the stake is lost. One bet per trip. 18+ only."
            : `Cash out before the ${game === "jet" ? "jet" : "rocket"} flies away to win your stake times the multiplier. If it flies away first, the stake is lost. One bet per round. 18+ only.`}
        </p>
      </div>

      <section aria-label="Players this round" className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 lg:col-span-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm font-bold">Players this round</span>
          <span className="text-xs text-muted">
            {s.totals.count} bet{s.totals.count === 1 ? "" : "s"} · {naira(s.totals.staked)} staked
          </span>
        </div>
        {s.players.length === 0 ? (
          <p className="m-0 text-sm text-muted">No bets yet. Be the first!</p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-1.5 p-0">
            {s.players.map((p, i) => (
              <li
                key={i}
                className={`flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-sm ${p.status === "won" ? "bg-success-tint" : p.status === "lost" ? "bg-danger-tint/60" : "bg-field"} ${p.me ? "ring-1 ring-orange" : ""}`}
              >
                <span className="truncate">{p.me ? "You" : p.name}</span>
                <span className="flex shrink-0 items-center gap-2 tabular-nums">
                  <span className="text-xs text-muted">{naira(p.stake)}</span>
                  {p.status === "won" && p.cashout ? (
                    <strong className="text-success">{formatX(p.cashout)}</strong>
                  ) : p.status === "lost" ? (
                    <span className="text-xs text-danger">lost</span>
                  ) : (
                    <span className="text-xs text-muted">in</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
