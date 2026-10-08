"use client";

import { useState } from "react";
import { cardStartAction, whotAction } from "@/app/actions/games";
import { SHAPES, WHOT_PAYOUT, type Shape, type WCard } from "@/lib/whot";
import type { WhotView } from "@/server/cards";

type Limits = { minStake: number; maxStake: number };
type Msg = { error?: string; success?: string } | null;
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MAROON = "#7a1424";
const SPECIAL: Record<number, string> = { 1: "Hold on", 2: "Pick two", 5: "Pick three", 8: "Suspension", 14: "General market", 20: "I need" };

/** A Whot shape drawn in SVG (the Whot 20 gets its own lettering). */
function ShapeMark({ s, size = 24 }: { s: Shape; size?: number }) {
  const p = { fill: MAROON };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {s === "circle" && <circle cx="12" cy="12" r="10" {...p} />}
      {s === "triangle" && <polygon points="12,2 23,22 1,22" {...p} />}
      {s === "cross" && <path d="M8 1h8v7h7v8h-7v7H8v-7H1V8h7z" {...p} />}
      {s === "square" && <rect x="2" y="2" width="20" height="20" {...p} />}
      {s === "star" && <polygon points="12,1 15,9 23,9 17,14 19,23 12,18 5,23 7,14 1,9 9,9" {...p} />}
      {s === "whot" && <text x="12" y="16" textAnchor="middle" fontSize="11" fontWeight="900" {...p}>W</text>}
    </svg>
  );
}

function WhotCard({ card, back, small, glow }: { card?: WCard; back?: boolean; small?: boolean; glow?: boolean }) {
  const size = small ? "h-14 w-10 sm:h-16 sm:w-11" : "h-[5.5rem] w-[3.6rem] sm:h-28 sm:w-[4.75rem]";
  if (back || !card)
    return (
      <span className={`${size} flex shrink-0 items-center justify-center rounded-lg border-2 border-white bg-[#7a1424] text-[10px] font-black italic text-white shadow-lg`} aria-label="Face-down card">
        WHOT
      </span>
    );
  return (
    <span
      className={`${size} flex shrink-0 flex-col justify-between rounded-lg border bg-[#fdf6e3] p-1 font-extrabold shadow-lg ${glow ? "ring-4 ring-orange" : "border-[#d6c9a8]"}`}
      style={{ color: MAROON }}
      aria-label={card.n === 20 ? "Whot 20" : `${card.s} ${card.n}`}
    >
      <span className="text-left text-sm leading-none">{card.n}</span>
      <span className="flex justify-center">{card.n === 20 ? <span className="text-[13px] font-black italic">WHOT</span> : <ShapeMark s={card.s} size={small ? 18 : 28} />}</span>
      <span className="rotate-180 text-left text-sm leading-none">{card.n}</span>
    </span>
  );
}

/** Naija Whot! against the computer. */
export function WhotGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: WhotView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("200");
  const [game, setGame] = useState<WhotView | null>(initial);
  const [ask, setAsk] = useState<number | null>(null); // the Whot 20 waiting for a shape
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = game?.status === "open";
  const canPlay = !!game && live && game.playable.some(Boolean);

  function after(g: WhotView, bal: number) {
    setGame(g);
    setBalance(bal);
    if (g.status === "won") setMsg({ success: `Check up! You won ${naira(g.payout ?? 0)}.` });
    else if (g.status === "push") setMsg({ success: "Equal count. Your stake is back in your wallet." });
    else if (g.status === "lost") setMsg({ error: "The computer finished first. Better luck next game." });
  }
  async function deal() {
    setBusy(true);
    setMsg(null);
    const r = await cardStartAction("whot", stake);
    if (!r.ok) setMsg({ error: r.error });
    else after(r.game as WhotView, r.balance);
    setBusy(false);
  }
  async function play(i: number | null, shape: Shape | null = null) {
    if (i !== null && game?.hand[i]?.n === 20 && !shape) {
      setAsk(i);
      return;
    }
    setAsk(null);
    setBusy(true);
    setMsg(null);
    const r = await whotAction(i, shape);
    if (!r.ok) setMsg({ error: r.error });
    else after(r.game, r.balance);
    setBusy(false);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col items-center gap-4 rounded-2xl bg-[#0b3d24] p-3 text-white sm:p-4">
        {/* The computer */}
        <div className="flex w-full flex-col items-center gap-1">
          <span className="text-xs font-bold uppercase tracking-wide text-white/70">Computer · {game ? (game.cpuHand ?? Array(game.cpuCount).fill(null)).length : 5} cards</span>
          <div className="flex max-w-full flex-wrap justify-center gap-1">
            {game?.cpuHand
              ? game.cpuHand.map((c, i) => <WhotCard key={i} card={c} small />)
              : Array.from({ length: Math.min(game?.cpuCount ?? 5, 14) }, (_, i) => <WhotCard key={i} back small />)}
          </div>
        </div>

        {/* Market and the top card */}
        <div className="flex items-center gap-6">
          <button
            type="button"
            disabled={!live || busy || canPlay}
            onClick={() => play(null)}
            className="flex flex-col items-center gap-1 disabled:cursor-not-allowed"
            title={canPlay ? "You have a card to play" : "Go to market"}
          >
            <WhotCard back />
            <span className="text-[11px] font-bold text-white/80">Market · {game?.market ?? 43}</span>
          </button>
          <div className="flex flex-col items-center gap-1">
            {game ? <WhotCard card={game.top} /> : <WhotCard back />}
            <span className="text-[11px] font-bold text-white/80">{game?.need ? <span className="rounded bg-orange px-2 py-0.5 text-white">I need: {game.need}</span> : "On the table"}</span>
          </div>
        </div>

        {/* The member's hand */}
        <div className="flex w-full flex-col items-center gap-1">
          <span className="text-xs font-bold uppercase tracking-wide text-white/70">Your hand{game ? ` · ${game.hand.length} cards` : ""}</span>
          <div className="flex max-w-full flex-wrap justify-center gap-1.5">
            {(game?.hand ?? []).map((c, i) => (
              <button
                key={i}
                type="button"
                disabled={!live || busy || !game!.playable[i]}
                onClick={() => play(i)}
                className="rounded-lg transition-transform enabled:hover:-translate-y-1 disabled:opacity-60"
                aria-label={`Play ${c.n === 20 ? "Whot 20" : `${c.s} ${c.n}`}`}
              >
                <WhotCard card={c} glow={live && game!.playable[i]} />
              </button>
            ))}
            {!game && <span className="text-sm text-white/70">Deal to start a game.</span>}
          </div>
        </div>

        {ask !== null && (
          <div className="flex flex-col items-center gap-2 rounded-xl bg-black/40 p-3">
            <span className="text-sm font-bold">I need… pick a shape</span>
            <div className="flex flex-wrap justify-center gap-2">
              {SHAPES.map((s) => (
                <button key={s} type="button" onClick={() => play(ask, s)} className="flex flex-col items-center gap-0.5 rounded-lg bg-[#fdf6e3] px-3 py-2 text-xs font-bold capitalize" style={{ color: MAROON }}>
                  <ShapeMark s={s} />
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
        <span className="text-sm text-muted">
          Wallet <strong className="text-ink">{naira(balance)}</strong>
        </span>
        {live ? (
          <>
            <p className="m-0 text-sm text-muted">
              Stake {naira(game!.stake)} · win pays {naira(Math.floor((game!.stake * WHOT_PAYOUT) / 100))}. {canPlay ? "Tap a glowing card to play it." : "No card to play: go to market."}
            </p>
            <button type="button" disabled={busy || canPlay} onClick={() => play(null)} className="h-12 w-full rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-50">
              {busy ? "Playing…" : "Go to market"}
            </button>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1 text-xs font-semibold">
              Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
              <input value={stake} onChange={(e) => setStake(e.target.value)} inputMode="decimal" disabled={busy} className="h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {[100, 500, 1000, 5000].map((v) => (
                <button key={v} type="button" disabled={busy} onClick={() => setStake(String(v))} className="h-8 rounded-md border border-line text-xs font-semibold hover:border-orange">
                  ₦{v.toLocaleString("en-US")}
                </button>
              ))}
            </div>
            <button type="button" disabled={busy} onClick={deal} className="h-12 w-full rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60">
              {busy ? "Dealing…" : game ? "New game" : "Deal"}
            </button>
          </>
        )}
        {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        {game && (
          <ol className="m-0 flex list-none flex-col gap-0.5 rounded-md bg-field p-2 text-xs text-body" aria-label="What happened">
            {game.log.map((l, i) => <li key={i}>{l}</li>)}
          </ol>
        )}
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs text-muted">
          {Object.entries(SPECIAL).map(([n, t]) => (
            <div key={n} className="contents">
              <dt className="font-bold text-ink">{n}</dt>
              <dd className="m-0">{t}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 text-xs leading-relaxed text-muted">Real money from your wallet. Cards are shuffled by the site&apos;s random-number system. 18+ only.</p>
      </div>
    </div>
  );
}
