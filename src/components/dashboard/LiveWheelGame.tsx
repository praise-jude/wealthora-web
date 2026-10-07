"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lwPlaceAction, lwPollAction } from "@/app/actions/games";
import { LW_CLOSE_MS, LW_COLOURS, LW_SEGMENTS, LW_SPIN_MS, LW_VALUES, lwSpinAt, lwSpinFor } from "@/lib/livewheel";
import type { LwTicket } from "@/server/livewheel";

type Poll = { tickets: LwTicket[]; balance: number; history: number[]; last: { spin: number; segment: number } | null };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const f2 = (n: number) => n.toFixed(2);
const SEG = 360 / LW_SEGMENTS.length;

/** The shared wheel: bets for the next spin, the wheel turning at spin time, recent results and the member's bets. */
export function LiveWheelGame({ initial, serverNow, limits }: { initial: Poll; serverNow: number; limits: { minStake: number; maxStake: number } }) {
  const [data, setData] = useState<Poll>(initial);
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [value, setValue] = useState<number>(2);
  const [stake, setStake] = useState("200");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const p = await lwPollAction().catch(() => null);
    if (p) setData(p);
  }, []);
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
  const spin = lwSpinFor(now);
  useEffect(() => {
    const soon = setTimeout(refresh, 1_200);
    const after = setTimeout(refresh, LW_SPIN_MS + 1_500);
    return () => {
      clearTimeout(soon);
      clearTimeout(after);
    };
  }, [spin, refresh]);

  const left = lwSpinAt(spin) - now;
  const closing = left < LW_CLOSE_MS;
  // The last spin turns for LW_SPIN_MS after its time, easing to a stop on its segment.
  const last = data.last;
  const since = last ? now - lwSpinAt(last.spin) : Infinity;
  const target = last ? 360 * 6 + (360 - (last.segment * SEG + SEG / 2)) : 0;
  const p = Math.min(1, Math.max(0, since / LW_SPIN_MS));
  const turn = last ? target * (1 - (1 - p) ** 3) : 0;
  const spinning = since < LW_SPIN_MS;
  const landed = last && !spinning ? LW_SEGMENTS[last.segment]! : null;

  async function place() {
    setBusy(true);
    setMsg(null);
    const r = await lwPlaceAction(value, stake);
    setMsg(r.ok ? { success: `Bet ${r.ref}: ${naira(Math.round(Number(stake) * 100))} on ${value}x for spin #${r.spin % 100_000}.` } : { error: r.error });
    if (r.ok) await refresh();
    setBusy(false);
  }

  const R = 140;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col items-center gap-4 rounded-2xl bg-black p-4 text-white">
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="flex gap-1.5 overflow-x-auto" aria-label="Last spins">
              {data.history.map((v, i) => (
                <span key={i} className="grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-extrabold text-black" style={{ background: LW_COLOURS[v] }}>
                  {v}
                </span>
              ))}
            </span>
            <span className={`rounded-full px-3 py-1 text-sm font-extrabold tabular-nums ${closing ? "bg-danger-tint text-danger" : "bg-orange text-white"}`}>
              Next spin in {Math.floor(left / 60_000)}:{String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}
            </span>
          </div>
          <div className="relative w-full max-w-[300px]">
            <span className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 text-3xl text-white drop-shadow" aria-hidden>
              ▼
            </span>
            <svg viewBox="-150 -150 300 300" className="h-auto w-full" role="img" aria-label={landed ? `The wheel stopped on ${landed}x` : "The wheel"}>
              <circle r={148} fill="#78350f" />
              <g style={{ transform: `rotate(${f2(turn)}deg)` }}>
                {LW_SEGMENTS.map((v, i) => {
                  const a0 = ((i * SEG - 90) * Math.PI) / 180, a1 = (((i + 1) * SEG - 90) * Math.PI) / 180;
                  return (
                    <g key={i}>
                      <path d={`M0,0 L${f2(R * Math.cos(a0))},${f2(R * Math.sin(a0))} A${R},${R} 0 0,1 ${f2(R * Math.cos(a1))},${f2(R * Math.sin(a1))} Z`} fill={LW_COLOURS[v]} stroke="#000" strokeWidth={1.5} />
                      <text x={0} y={-R + 20} textAnchor="middle" transform={`rotate(${f2(i * SEG + SEG / 2)})`} className="fill-black text-[13px] font-extrabold">
                        {v}
                      </text>
                    </g>
                  );
                })}
              </g>
              <circle r={30} fill="#111827" stroke="#facc15" strokeWidth={3} />
              <text y={6} textAnchor="middle" className="fill-white text-[16px] font-extrabold">
                {landed ? `${landed}x` : spinning ? "…" : ""}
              </text>
            </svg>
          </div>
          <span className="text-sm text-gray-300">{spinning ? "Spinning…" : landed ? `Last spin: ${landed}x` : "Waiting for the first spin"}</span>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
          <span className="text-sm text-muted">
            Wallet <strong className="text-ink">{naira(data.balance)}</strong>
          </span>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Bet on">
            {LW_VALUES.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setValue(v)}
                aria-pressed={value === v}
                className={`flex h-14 flex-col items-center justify-center rounded-lg text-sm font-extrabold text-black ${value === v ? "ring-4 ring-orange" : "opacity-80"}`}
                style={{ background: LW_COLOURS[v] }}
              >
                {v}x
                <span className="text-[10px] font-semibold">{LW_SEGMENTS.filter((s) => s === v).length}/25</span>
              </button>
            ))}
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
            <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
          </label>
          <button type="button" disabled={busy} onClick={place} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
            {busy ? "Placing…" : `Bet on ${value}x${closing ? " (next spin)" : ""}`}
          </button>
          {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
          {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
          <p className="m-0 text-xs leading-relaxed text-muted">One wheel for everyone, every 2 minutes. You can back several values on the same spin. Real money. 18+ only.</p>
        </div>
      </div>

      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4" aria-label="My Live Wheel bets">
        <span className="text-sm font-bold">My bets</span>
        {data.tickets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No bets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {data.tickets.map((t) => (
              <li key={t.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                <span>
                  <strong>{t.value}x</strong> · stake {naira(t.stake)} <span className="text-xs text-muted">· {t.ref} · spin #{t.spin % 100_000}</span>
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${t.status === "won" ? "bg-success-tint text-success" : t.status === "lost" ? "bg-danger-tint text-danger" : "bg-blue/15 text-blue"}`}>
                  {t.status === "won" ? `Won ${naira(t.payout ?? 0)}` : t.status === "lost" ? "Lost" : "Waiting for the spin"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
