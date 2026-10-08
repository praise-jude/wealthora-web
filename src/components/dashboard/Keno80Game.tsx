"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { k80PlaceAction, k80PollAction } from "@/app/actions/games";
import { formatMult } from "@/lib/games";
import { DRAW_GAMES, drawAt, drawFor, type DrawKey } from "@/lib/keno80";
import type { K80Ticket as LottoTicket } from "@/server/keno80";

type Limits = { minStake: number; maxStake: number };
type Poll = { tickets: LottoTicket[]; balance: number; last: { draw: number; balls: number[] } | null };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
/** Ball colours by range, like a real lottery machine. */
const ballColour = (n: number) => ["bg-red-600", "bg-blue-600", "bg-green-600", "bg-yellow-500", "bg-purple-600", "bg-orange", "bg-pink-600", "bg-teal-600", "bg-indigo-600"][Math.floor((n - 1) / 10)]!;

/** Keno 80 and Lotto 5/90: the same draw screen with each game's numbers, balls and pay table. */
export function Keno80Game({ game = "keno80", initial, serverNow, limits }: { game?: DrawKey; initial: Poll; serverNow: number; limits: Limits }) {
  const G = DRAW_GAMES[game];
  const { numbers: LOTTO_NUMBERS, drawn: LOTTO_DRAWN, closeMs: LOTTO_CLOSE_MS, showMs: LOTTO_SHOW_MS, maxPick: LOTTO_PICK, pays: K80_PAYS } = G;
  const lottoDrawAt = (n: number) => drawAt(G, n);
  const lottoDrawFor = (t: number) => drawFor(G, t);
  const [data, setData] = useState<Poll>(initial);
  // Server clock minus this device's clock, so the countdown matches the draw.
  const skew = useRef<number | null>(null);
  const [now, setNow] = useState(serverNow);
  const [picks, setPicks] = useState<number[]>([]);
  const [stake, setStake] = useState("100");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const p = await k80PollAction(game).catch(() => null);
    if (p) setData(p);
  }, [game]);
  useEffect(() => {
    if (skew.current === null) skew.current = serverNow - Date.now();
    const t = setInterval(() => setNow(Date.now() + (skew.current ?? 0)), 250);
    return () => clearInterval(t);
  }, [serverNow]);
  // Fetch the new draw just after it happens, and every 15 seconds otherwise.
  const draw = lottoDrawFor(now);
  useEffect(() => {
    const soon = setTimeout(refresh, 1_500);
    const t = setInterval(refresh, 15_000);
    return () => {
      clearTimeout(soon);
      clearInterval(t);
    };
  }, [draw, refresh]);

  const left = lottoDrawAt(draw) - now;
  const closing = left < LOTTO_CLOSE_MS;
  const mm = Math.floor(left / 60_000), ss = Math.floor((left % 60_000) / 1000);
  // Balls of the last draw come out one by one over LOTTO_SHOW_MS after its draw time.
  const last = data.last;
  const shown = last ? Math.min(LOTTO_DRAWN, Math.floor(((now - lottoDrawAt(last.draw)) / LOTTO_SHOW_MS) * LOTTO_DRAWN) + 1) : 0;
  const balls = last ? last.balls.slice(0, shown) : [];

  function toggle(n: number) {
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < LOTTO_PICK ? [...p, n] : p));
  }
  function lucky() {
    const all = Array.from({ length: LOTTO_NUMBERS }, (_, i) => i + 1);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    setPicks(all.slice(0, picks.length || Math.min(5, LOTTO_PICK)).sort((a, b) => a - b));
  }
  async function place() {
    setBusy(true);
    setMsg(null);
    const r = await k80PlaceAction(picks, stake, game);
    if (r.ok) {
      setMsg({ success: `Ticket ${r.ref} is in draw ${r.draw % 100_000}. Good luck!` });
      setPicks([]);
      await refresh();
    } else setMsg({ error: r.error });
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-4 rounded-2xl bg-black p-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold">Last draw {last ? `#${last.draw % 100_000}` : ""}</span>
            <span className={`rounded-full px-3 py-1 text-sm font-extrabold tabular-nums ${closing ? "bg-danger-tint text-danger" : "bg-orange text-white"}`}>
              Next draw in {mm}:{String(ss).padStart(2, "0")}
            </span>
          </div>
          <div className="flex min-h-12 flex-wrap gap-2" aria-live="polite" aria-label="Balls drawn">
            {balls.length ? (
              balls.map((b) => (
                <span key={b} className={`flex size-9 items-center justify-center rounded-full text-sm font-extrabold text-white shadow-[inset_-3px_-3px_6px_rgba(0,0,0,.35)] ${ballColour(b)}`}>
                  {b}
                </span>
              ))
            ) : (
              <span className="text-sm text-gray-400">The first draw is on its way.</span>
            )}
          </div>
          <div className="grid grid-cols-10 gap-1">
            {Array.from({ length: LOTTO_NUMBERS }, (_, i) => i + 1).map((n) => {
              const mine = picks.includes(n), hit = balls.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => toggle(n)}
                  aria-pressed={mine}
                  className={`flex aspect-square items-center justify-center rounded-lg text-sm font-bold ${mine ? "bg-orange text-white" : hit ? "bg-white/30 text-white" : "bg-white/10 text-gray-300 hover:bg-white/20"}`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
          <span className="text-sm text-muted">
            Wallet <strong className="text-ink">{naira(data.balance)}</strong>
          </span>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">
              {picks.length} of up to {LOTTO_PICK} picked {picks.length ? `: ${[...picks].sort((a, b) => a - b).join(", ")}` : ""}
            </span>
            <span className="flex gap-2">
              <button type="button" onClick={lucky} className="font-semibold text-orange">
                Lucky dip
              </button>
              <button type="button" onClick={() => setPicks([])} className="text-muted">
                Clear
              </button>
            </span>
          </div>
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
            <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" className={input} />
          </label>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {picks.length === 0 ? (
              <span className="text-muted">Pick 1 to {LOTTO_PICK} numbers to see what they pay.</span>
            ) : (
              Object.entries(K80_PAYS[picks.length] ?? {}).map(([hits, m]) => (
                <span key={hits} className="rounded-full bg-field px-2.5 py-1">
                  {hits} of {picks.length} <strong>{formatMult(m)}</strong>
                </span>
              ))
            )}
          </div>
          <button type="button" disabled={busy || picks.length === 0} onClick={place} className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
            {busy ? "Placing…" : picks.length ? (closing ? "Play the next draw" : "Play this draw") : `Pick 1 to ${LOTTO_PICK} numbers`}
          </button>
          {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
          {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
          <p className="m-0 text-xs leading-relaxed text-muted">{LOTTO_DRAWN} balls from {LOTTO_NUMBERS} are drawn every {G.ms / 60_000} minutes. Tickets close 10 seconds before the draw. Real money from your wallet. 18+ only.</p>
        </div>
      </div>

      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4" aria-label={`My ${G.name} tickets`}>
        <span className="text-sm font-bold">My tickets</span>
        {data.tickets.length === 0 ? (
          <p className="m-0 text-sm text-muted">No tickets yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {data.tickets.map((t) => (
              <li key={t.ref} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                <span className="flex flex-col">
                  <span className="font-semibold tabular-nums">{t.picks.join(" · ")}</span>
                  <span className="text-xs text-muted">
                    {t.ref} · draw {t.draw % 100_000} · stake {naira(t.stake)}
                  </span>
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${t.status === "won" ? "bg-success-tint text-success" : t.status === "lost" ? "bg-danger-tint text-danger" : "bg-blue/15 text-blue"}`}>
                  {t.status === "won" ? `${t.hits} matched · won ${naira(t.payout ?? 0)}` : t.status === "lost" ? `${t.hits} matched` : "Waiting for the draw"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
