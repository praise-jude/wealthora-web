"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { raceBetAction } from "@/app/actions/racing";
import { cn } from "@/components/ui/cn";
import { formatOdds } from "@/lib/betting";
import { CLOSE_MS, offAt, RACE_SETUP, raceCardFor, type RaceKind, LUDO_COLOURS } from "@/lib/vracing";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const COLOURS = ["#ef4444", "#3b82f6", "#f8fafc", "#111827", "#f97316", "#22c55e", "#a855f7", "#eab308"];
const ease = (t: number) => 1 - (1 - t) ** 2;

/** A scheduled virtual race: the card taking bets, and the previous race running on the track. */
export function VirtualRace({ kind, race, lastOrder, serverNow, balance, limits }: {
  kind: RaceKind; race: number; lastOrder: number[] | null; serverNow: number; balance: number; limits: { minStake: number; maxStake: number };
}) {
  const setup = RACE_SETUP[kind];
  const router = useRouter();
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [pick, setPick] = useState<{ runner: number; market: "win" | "place" } | null>(null);
  const [stake, setStake] = useState("500");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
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
  const off = offAt(kind, race);
  const prevOff = offAt(kind, race - 1);
  useEffect(() => {
    const once = (k: string) => {
      if (refreshed.current.has(k)) return;
      refreshed.current.add(k);
      router.refresh();
    };
    if (now >= off) once(`o${race}`);
    if (now >= prevOff + setup.runMs + 1_500) once(`s${race}`);
  }, [now, off, prevOff, race, router, setup.runMs]);

  const card = raceCardFor(kind, race);
  const prevCard = raceCardFor(kind, race - 1);
  const left = Math.max(0, off - now);
  const closed = left < CLOSE_MS;
  const t = Math.min(1, Math.max(0, (now - prevOff) / setup.runMs));
  const finished = t >= 1;
  /** The runner's number badge: its Ludo colour in Ludo Race, the racing silks otherwise. */
  const badge = (name: string, i: number) =>
    kind === "ludo" ? { background: LUDO_COLOURS[name] ?? "#888", color: name === "Yellow" ? "#000" : "#fff" } : { background: COLOURS[i], color: i === 2 ? "#000" : "#fff" };
  const sel = pick ? card[pick.runner]! : null;
  const odds = sel && pick ? (pick.market === "win" ? sel.win : sel.place) : 0;
  const stakeKobo = Math.round(Number(stake.replace(/,/g, "")) * 100) || 0;

  /** Where runner i is (0–100) at time t: everyone surges and fades, and they cross the line in the drawn order. */
  const pos = (i: number) => {
    if (!lastOrder) return 0;
    const place = lastOrder.indexOf(i);
    const end = 100 - place * (kind === "dogs" ? 4 : kind === "ludo" ? 6 : 3);
    const wobble = Math.sin(t * 9 + i * 1.7) * 3 * (1 - t);
    return Math.max(0, Math.min(end, end * ease(t) + wobble));
  };

  function place() {
    if (!pick || !sel) return;
    setMsg(null);
    start(async () => {
      const r = await raceBetAction(kind, race, pick.runner, pick.market, odds, stake);
      setMsg(r);
      if (r.success) setPick(null);
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-label="Race running" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Race {(race - 1) % 10_000}</span>
            <span className={cn("text-sm font-extrabold", finished ? "text-muted" : "text-danger")}>{!lastOrder ? "Waiting" : finished ? "Result" : "RUNNING"}</span>
          </div>
          <div className={cn("flex flex-col gap-1.5 p-3", kind === "ludo" ? "bg-[#f5efe0]" : "bg-[#14532d]")}>
            {prevCard.map((r, i) => (
              <div key={i} className={cn("relative overflow-hidden rounded", kind === "ludo" ? "h-10" : "h-8 bg-[#166534]")} style={kind === "ludo" ? { background: `${LUDO_COLOURS[r.name] ?? "#888"}33`, border: `2px solid ${LUDO_COLOURS[r.name] ?? "#888"}` } : undefined}>
                <span className="absolute inset-y-0 right-2 w-0.5 bg-white/80" aria-hidden />
                <span
                  className="absolute top-1/2 flex -translate-y-1/2 -scale-x-100 items-center text-xl"
                  style={{ left: `calc(${pos(i)}% * 0.9)` }}
                  aria-hidden
                >
                  {kind === "ludo" ? (
                    <span className="block size-6 -scale-x-100 rounded-full border-2 border-white shadow-[0_2px_4px_rgba(0,0,0,.4)]" style={{ background: LUDO_COLOURS[r.name] }} />
                  ) : kind === "dogs" ? (
                    "🐕"
                  ) : (
                    "🏇"
                  )}
                </span>
                <span className={cn("absolute left-10 top-1/2 flex -translate-y-1/2 items-center gap-1.5 text-xs font-bold", kind === "ludo" ? "text-[#1b1a17]" : "text-white")}>
                  <span className="grid size-5 place-items-center rounded-sm text-[11px] font-extrabold ring-1 ring-white/40" style={badge(r.name, i)}>
                    {r.no}
                  </span>
                  {r.name}
                </span>
              </div>
            ))}
          </div>
          {lastOrder && finished && (
            <ol className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-3 text-sm">
              {lastOrder.slice(0, setup.placeTop + 1).map((i, k) => (
                <li key={i}>
                  <strong>{["1st", "2nd", "3rd", "4th"][k]}</strong> {prevCard[i]!.no}. {prevCard[i]!.name}
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-label="Next race" className="overflow-hidden rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-line bg-field px-4 py-3">
            <span className="text-[13px] font-bold uppercase tracking-wide text-muted">Race {race % 10_000} · card</span>
            <span className={cn("rounded-full px-3 py-1 text-sm font-extrabold tabular-nums", closed ? "bg-danger-tint text-danger" : "bg-orange text-white")}>
              {closed ? "Off!" : `Off in ${Math.floor(left / 60_000)}:${String(Math.floor((left % 60_000) / 1000)).padStart(2, "0")}`}
            </span>
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2 gap-y-1.5 p-3 text-sm">
            <span className="text-xs text-muted">Runner</span>
            <span className="w-16 text-center text-xs text-muted">Win</span>
            <span className="w-16 text-center text-xs text-muted">Place (top {setup.placeTop})</span>
            {card.map((r, i) => (
              <div key={i} className="contents">
                <span className="flex items-center gap-2 font-semibold">
                  <span className="grid size-6 place-items-center rounded-sm text-xs font-extrabold ring-1 ring-white/40" style={badge(r.name, i)}>
                    {r.no}
                  </span>
                  {r.name}
                </span>
                {(["win", "place"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={closed}
                    onClick={() => setPick((p) => (p?.runner === i && p.market === m ? null : { runner: i, market: m }))}
                    className={cn("h-10 w-16 rounded-md font-bold disabled:opacity-40", pick?.runner === i && pick.market === m ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}
                  >
                    {formatOdds(m === "win" ? r.win : r.place)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>

      <aside aria-label="Race bet slip" className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4">
        <span className="text-base font-bold">Race bet slip</span>
        <span className="text-xs text-muted">Wallet {naira(balance)}</span>
        {sel && pick ? (
          <p className="m-0 rounded-md bg-field px-3 py-2 text-sm">
            {sel.no}. {sel.name} to {pick.market === "win" ? "win" : `place (top ${setup.placeTop})`}
            <strong className="float-right">{formatOdds(odds)}</strong>
          </p>
        ) : (
          <p className="m-0 text-sm text-muted">Tap a Win or Place price on the race card. A new race every {setup.every / 60_000} minutes.</p>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
          <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className="h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
        </label>
        {sel && stakeKobo > 0 && <span className="text-sm">Pays <strong>{naira(Math.floor((stakeKobo * odds) / 100))}</strong></span>}
        <button type="button" disabled={pending || closed || !sel || stakeKobo < limits.minStake || stakeKobo > limits.maxStake} onClick={place} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
          {pending ? "Placing…" : "Place bet"}
        </button>
        {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        <p className="m-0 text-xs text-muted">Real money. Results are computer-simulated and decided before the off. 18+ only.</p>
      </aside>
    </div>
  );
}
