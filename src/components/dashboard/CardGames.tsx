"use client";

import { useState } from "react";
import { blackjackAction, cardStartAction, hiloAction, penaltyAction, playGameAction, pokerDrawAction } from "@/app/actions/games";
import { bacTotal, POKER_HANDS, POKER_PAYS, pokerHand, formatMult, hiloChance, hiloMultiplier, PENALTY_KICKS, RANK, RED, rouletteLabel, rouletteMultiplier, SUIT, WHEEL_ORDER, type Card } from "@/lib/games";
import type { BjView, HiloView, PenaltyView, PokerView } from "@/server/cards";

type Limits = { minStake: number; maxStake: number };
type Msg = { error?: string; success?: string } | null;

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Round SVG coordinates so the server and the browser write exactly the same numbers. */
const f2 = (n: number) => n.toFixed(2);
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const playBtn = "h-12 w-full rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60";
const ghostBtn = "h-12 w-full rounded-xl border border-line text-sm font-bold text-ink hover:border-orange disabled:opacity-50";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jackpotNote = (r: { jackpot?: number }) => (r.jackpot ? ` 🎉 And you won the JACKPOT: ${naira(r.jackpot)}!` : "");

function Panel({ board, children, balance, msg }: { board: React.ReactNode; children: React.ReactNode; balance: number; msg: Msg }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-h-72 min-w-0 flex-col items-center justify-center gap-4 rounded-2xl bg-[#0b3d24] p-4 text-white">{board}</div>
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
        <span className="text-sm text-muted">
          Wallet <strong className="text-ink">{naira(balance)}</strong>
        </span>
        {children}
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
        <p className="m-0 text-xs leading-relaxed text-muted">Real money from your wallet. Cards and results come from the site&apos;s own random-number system. 18+ only.</p>
      </div>
    </div>
  );
}

function StakeBox({ value, onChange, limits, disabled }: { value: string; onChange: (v: string) => void; limits: Limits; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Stake (₦{(limits.minStake / 100).toLocaleString("en-US")} to ₦{(limits.maxStake / 100).toLocaleString("en-US")})
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" disabled={disabled} className={input} />
      </label>
      <div className="grid grid-cols-4 gap-1.5">
        {[100, 500, 1000, 5000].map((v) => (
          <button key={v} type="button" disabled={disabled} onClick={() => onChange(String(v))} className="h-8 rounded-md border border-line text-xs font-semibold hover:border-orange disabled:opacity-60">
            ₦{v.toLocaleString("en-US")}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A playing card; `back` shows the reverse. */
function PlayingCard({ card, back, big }: { card?: Card; back?: boolean; big?: boolean }) {
  const size = big ? "h-36 w-24 text-3xl" : "h-24 w-16 text-xl";
  if (back || !card)
    return <span className={`${size} flex items-center justify-center rounded-lg border-2 border-white bg-[repeating-linear-gradient(45deg,#1d4ed8_0_6px,#1e40af_6px_12px)] shadow-lg`} aria-label="Face-down card" />;
  const red = card.s === 1 || card.s === 2;
  return (
    <span className={`${size} flex flex-col justify-between rounded-lg bg-white p-1.5 font-extrabold shadow-lg ${red ? "text-red-600" : "text-gray-900"}`} aria-label={`${RANK[card.r]} of ${["spades", "hearts", "diamonds", "clubs"][card.s]}`}>
      <span className="text-left text-[0.6em] leading-none">
        {RANK[card.r]}
        <br />
        {SUIT[card.s]}
      </span>
      <span className="text-center leading-none">{SUIT[card.s]}</span>
      <span className="rotate-180 text-left text-[0.6em] leading-none">
        {RANK[card.r]}
        <br />
        {SUIT[card.s]}
      </span>
    </span>
  );
}

// ---------- Roulette ----------

const OUTSIDE: [string, string][] = [["low", "1–18"], ["even", "Even"], ["red", "Red"], ["black", "Black"], ["odd", "Odd"], ["high", "19–36"]];

export function RouletteGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [bet, setBet] = useState("red");
  const [spin, setSpin] = useState<{ n: number; turn: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const seg = 360 / WHEEL_ORDER.length;

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("roulette", stake, { bet });
    if (r.ok) {
      const n = r.result.n as number;
      const want = 360 - (WHEEL_ORDER.indexOf(n) * seg + seg / 2);
      setSpin((s) => ({ n, turn: (s ? s.turn - (s.turn % 360) : 0) + 360 * 5 + want }));
      await sleep(3_200);
      setBalance(r.balance);
      setMsg(r.payout > 0 ? { success: `${n} ${n === 0 ? "green" : RED.includes(n) ? "red" : "black"}. You won ${naira(r.payout)}.${jackpotNote(r)}` } : { error: `${n} ${n === 0 ? "green" : RED.includes(n) ? "red" : "black"}. No win this time.${jackpotNote(r)}` });
    } else setMsg({ error: r.error });
    setBusy(false);
  }

  const R = 120;
  const colour = (n: number) => (n === 0 ? "#16a34a" : RED.includes(n) ? "#dc2626" : "#111827");
  const board = (
    <>
      <div className="relative w-full max-w-[260px]">
        <span className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 text-2xl text-orange" aria-hidden>
          ▼
        </span>
        <svg viewBox="-130 -130 260 260" className="h-auto w-full" role="img" aria-label={spin ? `Ball on ${spin.n}` : "Roulette wheel"}>
          <circle r={128} fill="#78350f" />
          <g style={{ transform: `rotate(${spin?.turn ?? 0}deg)`, transition: busy ? "transform 3s cubic-bezier(.15,.85,.25,1)" : "none" }}>
            {WHEEL_ORDER.map((n, i) => {
              const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
              return (
                <g key={n}>
                  <path d={`M0,0 L${f2(R * Math.cos(a0))},${f2(R * Math.sin(a0))} A${R},${R} 0 0,1 ${f2(R * Math.cos(a1))},${f2(R * Math.sin(a1))} Z`} fill={colour(n)} stroke="#d4a017" strokeWidth={0.6} />
                  <text x={0} y={-R + 13} textAnchor="middle" transform={`rotate(${i * seg + seg / 2})`} className="fill-white text-[9px] font-bold">
                    {n}
                  </text>
                </g>
              );
            })}
            <circle r={70} fill="#78350f" />
          </g>
          <circle r={40} fill="#d4a017" />
          <text y={8} textAnchor="middle" className="fill-black text-[22px] font-extrabold">
            {!busy && spin ? spin.n : ""}
          </text>
        </svg>
      </div>
      <div className="grid w-full max-w-md grid-cols-[auto_repeat(12,1fr)] gap-0.5 text-[11px] font-bold">
        <button type="button" onClick={() => setBet("n:0")} className={`row-span-3 rounded bg-green-700 px-1 ${bet === "n:0" ? "ring-2 ring-orange" : ""}`}>
          0
        </button>
        {[3, 2, 1].map((row) =>
          Array.from({ length: 12 }, (_, c) => c * 3 + row).map((n) => (
            <button key={n} type="button" onClick={() => setBet(`n:${n}`)} className={`h-7 rounded ${RED.includes(n) ? "bg-red-600" : "bg-gray-900"} ${bet === `n:${n}` ? "ring-2 ring-orange" : ""}`}>
              {n}
            </button>
          )),
        )}
      </div>
    </>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-3 gap-1.5">
        {OUTSIDE.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setBet(k)} aria-pressed={bet === k} className={`h-9 rounded-lg border text-xs font-bold ${bet === k ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {label}
          </button>
        ))}
        {["d1", "d2", "d3", "c1", "c2", "c3"].map((k) => (
          <button key={k} type="button" onClick={() => setBet(k)} aria-pressed={bet === k} className={`h-9 rounded-lg border text-xs font-bold ${bet === k ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {rouletteLabel(k)}
          </button>
        ))}
      </div>
      <p className="m-0 rounded-lg bg-field px-3 py-2 text-sm">
        Your bet: <strong>{rouletteLabel(bet)}</strong> · pays {formatMult(Math.max(...Array.from({ length: 37 }, (_, n) => rouletteMultiplier(bet, n))))}
        <span className="block text-xs text-muted">Tap a number on the table for a straight bet (36x).</span>
      </p>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Spinning…" : "Spin"}
      </button>
    </Panel>
  );
}

// ---------- Hi-Lo ----------

export function HiloGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: HiloView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [game, setGame] = useState<HiloView | null>(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = game?.status === "open";

  async function act(fn: () => Promise<{ ok: true; game: HiloView; balance: number; jackpot?: number } | { ok: false; error: string }>) {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    if (!r.ok) setMsg({ error: r.error });
    else {
      setGame(r.game);
      setBalance(r.balance);
      if (r.game.status === "won") setMsg({ success: `Cashed out at ${formatMult(r.game.mult)}: you won ${naira(r.game.payout ?? 0)}.` });
      else if (r.game.status === "lost") setMsg({ error: "Wrong guess. The stake is lost." });
      else if (r.jackpot) setMsg({ success: jackpotNote(r).trim() });
    }
    setBusy(false);
  }
  const card = game?.card;
  const steps = game?.steps ?? [];
  const nextMult = (g: "hi" | "lo") => (card ? hiloMultiplier([...steps, { from: card.r, guess: g }]) : 0);

  const board = (
    <>
      <div className="flex items-end gap-2 overflow-x-auto pb-1">
        {steps.slice(-5).map((st, i) => (
          <span key={i} className="flex flex-col items-center gap-1 opacity-60">
            <PlayingCard card={{ r: st.from, s: (i + st.from) % 4 }} />
            <span className="text-xs">{st.guess === "hi" ? "▲" : "▼"}</span>
          </span>
        ))}
        {card ? <PlayingCard card={card} big /> : <PlayingCard back big />}
      </div>
      {game && <span className="text-sm text-gray-200">{live ? (steps.length ? `${steps.length} right · now ${formatMult(game.mult)}` : "Higher or lower?") : game.status === "won" ? "You cashed out" : "Game over"}</span>}
    </>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      {live && card ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy || hiloChance(card.r, "hi") === 13} onClick={() => act(() => hiloAction("hi"))} className={ghostBtn}>
              ▲ Higher or same
              <span className="block text-xs font-normal text-muted">
                {Math.round((hiloChance(card.r, "hi") / 13) * 100)}% · {formatMult(nextMult("hi"))}
              </span>
            </button>
            <button type="button" disabled={busy || hiloChance(card.r, "lo") === 13} onClick={() => act(() => hiloAction("lo"))} className={ghostBtn}>
              ▼ Lower or same
              <span className="block text-xs font-normal text-muted">
                {Math.round((hiloChance(card.r, "lo") / 13) * 100)}% · {formatMult(nextMult("lo"))}
              </span>
            </button>
          </div>
          <button type="button" disabled={busy || !steps.length} onClick={() => act(() => hiloAction("cash"))} className={playBtn}>
            {steps.length ? `Cash out ${naira(Math.floor((game!.stake * game!.mult) / 100))}` : "Make a guess"}
          </button>
          <button type="button" disabled={busy || game!.skipsLeft < 1} onClick={() => act(() => hiloAction("skip"))} className="text-sm font-semibold text-orange disabled:text-muted">
            Skip this card ({game!.skipsLeft} left)
          </button>
        </>
      ) : (
        <>
          <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <p className="m-0 text-xs text-muted">Guess if the next card is higher or lower. Every right guess raises your winnings; cash out whenever you like.</p>
          <button type="button" disabled={busy} onClick={() => act(() => cardStartAction("hilo", stake) as never)} className={playBtn}>
            {busy ? "Dealing…" : "Deal"}
          </button>
        </>
      )}
    </Panel>
  );
}

// ---------- Blackjack ----------

export function BlackjackGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: BjView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("500");
  const [hand, setHand] = useState<BjView | null>(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = hand?.status === "open";

  async function act(fn: () => Promise<{ ok: true; game: BjView; balance: number; jackpot?: number } | { ok: false; error: string }>) {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    if (!r.ok) setMsg({ error: r.error });
    else {
      setHand(r.game);
      setBalance(r.balance);
      const g = r.game;
      const extra = jackpotNote(r);
      if (g.status === "won") setMsg({ success: `You win ${naira(g.payout ?? 0)}!${extra}` });
      else if (g.status === "push") setMsg({ success: `Push: your ${naira(g.stake)} is back.${extra}` });
      else if (g.status === "lost") setMsg({ error: `${g.playerTotal > 21 ? "Bust." : "Dealer wins."}${extra}` });
      else if (extra) setMsg({ success: extra.trim() });
    }
    setBusy(false);
  }

  const board = (
    <>
      <div className="flex flex-col items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-gray-300">Dealer {hand && !hand.hidden ? `· ${hand.dealerTotal}` : ""}</span>
        <div className="flex gap-2">
          {hand ? hand.dealer.map((c, i) => <PlayingCard key={i} card={c} />) : <PlayingCard back />}
          {hand?.hidden && <PlayingCard back />}
        </div>
      </div>
      <div className="flex flex-col items-center gap-2">
        <div className="flex gap-2">{hand ? hand.player.map((c, i) => <PlayingCard key={i} card={c} />) : [0, 1].map((i) => <PlayingCard key={i} back />)}</div>
        <span className="text-xs font-bold uppercase tracking-wide text-gray-300">You {hand ? `· ${hand.playerTotal}` : ""}</span>
      </div>
    </>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      {live ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} onClick={() => act(() => blackjackAction("hit"))} className={ghostBtn}>
              Hit
            </button>
            <button type="button" disabled={busy} onClick={() => act(() => blackjackAction("stand"))} className={playBtn}>
              Stand
            </button>
          </div>
          {hand!.canDouble && (
            <button type="button" disabled={busy} onClick={() => act(() => blackjackAction("double"))} className={ghostBtn}>
              Double ({naira(hand!.stake)} more, one card)
            </button>
          )}
          <span className="text-xs text-muted">Stake {naira(hand!.stake)}</span>
        </>
      ) : (
        <>
          <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <p className="m-0 text-xs leading-relaxed text-muted">Beat the dealer without going over 21. Blackjack pays 3 to 2, a win pays 2x. The dealer hits soft 17. Double on your first two cards.</p>
          <button type="button" disabled={busy} onClick={() => act(() => cardStartAction("blackjack", stake) as never)} className={playBtn}>
            {busy ? "Dealing…" : "Deal"}
          </button>
        </>
      )}
    </Panel>
  );
}

// ---------- Baccarat ----------

export function BaccaratGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("500");
  const [bet, setBet] = useState<"player" | "banker" | "tie">("banker");
  const [hands, setHands] = useState<{ player: Card[]; banker: Card[]; shown: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    setHands(null);
    const r = await playGameAction("baccarat", stake, { bet });
    if (r.ok) {
      const h = r.result as { player: Card[]; banker: Card[] };
      const total = h.player.length + h.banker.length;
      for (let i = 1; i <= total; i++) {
        setHands({ ...h, shown: i });
        await sleep(450);
      }
      setBalance(r.balance);
      const p = bacTotal(h.player), b = bacTotal(h.banker);
      const who = p === b ? `Tie ${p}–${b}` : p > b ? `Player wins ${p}–${b}` : `Banker wins ${b}–${p}`;
      setMsg(r.payout > 0 ? { success: `${who}. You get ${naira(r.payout)}.${jackpotNote(r)}` } : { error: `${who}.${jackpotNote(r)}` });
    } else setMsg({ error: r.error });
    setBusy(false);
  }
  // Deal order: player, banker, player, banker, then third cards.
  const visible = (side: "player" | "banker") => {
    if (!hands) return [];
    const order: [("player" | "banker"), number][] = [["player", 0], ["banker", 0], ["player", 1], ["banker", 1]];
    if (hands.player[2]) order.push(["player", 2]);
    if (hands.banker[2]) order.push(["banker", 2]);
    return order.slice(0, hands.shown).filter(([s]) => s === side).map(([s, i]) => hands[s][i]!);
  };
  const board = (
    <div className="grid w-full max-w-lg grid-cols-2 gap-4">
      {(["player", "banker"] as const).map((side) => {
        const cards = visible(side);
        return (
          <div key={side} className={`flex flex-col items-center gap-2 rounded-xl p-3 ${bet === side ? "bg-white/10" : ""}`}>
            <span className="text-xs font-bold uppercase tracking-wide text-gray-300">
              {side} {cards.length ? `· ${bacTotal(cards)}` : ""}
            </span>
            <div className="flex min-h-24 gap-1.5">{cards.length ? cards.map((c, i) => <PlayingCard key={i} card={c} />) : <PlayingCard back />}</div>
          </div>
        );
      })}
    </div>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Your bet">
        {([["player", "Player", "2x"], ["banker", "Banker", "1.95x"], ["tie", "Tie", "9x"]] as const).map(([k, label, pays]) => (
          <button key={k} type="button" onClick={() => setBet(k)} aria-pressed={bet === k} className={`flex h-14 flex-col items-center justify-center rounded-lg border text-sm font-bold ${bet === k ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {label}
            <span className="text-xs font-normal">{pays}</span>
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">Closest to 9 wins. Picture cards and tens count 0. A tie returns Player and Banker bets.</p>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Dealing…" : "Deal"}
      </button>
    </Panel>
  );
}

// ---------- Scratch card ----------

export function ScratchGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [card, setCard] = useState<{ cells: number[]; prize: number; open: boolean[]; stake: number; payout: number; jackpot?: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const allOpen = card ? card.open.every(Boolean) : false;

  function finish(c: NonNullable<typeof card>) {
    setMsg(c.prize ? { success: `Three ${formatMult(c.prize)}! You won ${naira(c.payout)}.${jackpotNote(c)}` } : { error: `No match this time.${jackpotNote(c)}` });
  }
  async function buy() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("scratch", stake, {});
    if (r.ok) {
      setCard({ cells: r.result.cells as number[], prize: r.result.prize as number, open: Array(9).fill(false), stake: Math.round(Number(stake) * 100), payout: r.payout, jackpot: r.jackpot });
      setBalance(r.balance);
    } else setMsg({ error: r.error });
    setBusy(false);
  }
  function scratch(i: number) {
    if (!card || card.open[i]) return;
    const next = { ...card, open: card.open.map((o, j) => o || j === i) };
    setCard(next);
    if (next.open.every(Boolean)) finish(next);
  }
  function revealAll() {
    if (!card) return;
    const next = { ...card, open: card.open.map(() => true) };
    setCard(next);
    finish(next);
  }

  const board = (
    <div className="flex w-full max-w-xs flex-col items-center gap-3 rounded-2xl bg-linear-to-br from-yellow-300 to-orange p-4 text-black shadow-xl">
      <span className="text-sm font-extrabold tracking-widest">MATCH 3 TO WIN</span>
      <div className="grid w-full grid-cols-3 gap-2">
        {Array.from({ length: 9 }, (_, i) => {
          const open = card?.open[i];
          const v = card?.cells[i];
          const win = allOpen && card?.prize && v === card.prize;
          return (
            <button
              key={i}
              type="button"
              disabled={!card || open}
              onClick={() => scratch(i)}
              className={`flex aspect-square items-center justify-center rounded-lg text-base font-extrabold transition ${
                open ? (win ? "bg-success text-white" : "bg-white text-gray-900") : "bg-[repeating-linear-gradient(135deg,#9ca3af_0_4px,#d1d5db_4px_8px)] text-transparent hover:brightness-110"
              }`}
              aria-label={open && v ? formatMult(v) : "Scratch"}
            >
              {open && v ? formatMult(v).replace(".00", "") : "?"}
            </button>
          );
        })}
      </div>
      <span className="text-xs">{card ? (allOpen ? "Card finished" : "Tap each square to scratch") : "Buy a card to play"}</span>
    </div>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      {card && !allOpen ? (
        <>
          <p className="m-0 text-sm text-muted">Your card is paid for. Scratch the squares one by one, or reveal them all.</p>
          <button type="button" onClick={revealAll} className={playBtn}>
            Reveal all
          </button>
        </>
      ) : (
        <>
          <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <p className="m-0 text-xs text-muted">Three of the same amount wins that many times your stake, up to 1000x.</p>
          <button type="button" disabled={busy} onClick={buy} className={playBtn}>
            {busy ? "Buying…" : card ? "Buy another card" : "Buy a card"}
          </button>
        </>
      )}
    </Panel>
  );
}

// ---------- Penalty shootout ----------

const AIM = ["Left", "Middle", "Right"];

export function PenaltyGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: PenaltyView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [game, setGame] = useState<PenaltyView | null>(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = game?.status === "open";
  const last = game?.kicks[game.kicks.length - 1];

  async function act(fn: () => Promise<{ ok: true; game: PenaltyView; balance: number; jackpot?: number } | { ok: false; error: string }>) {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    if (!r.ok) setMsg({ error: r.error });
    else {
      setGame(r.game);
      setBalance(r.balance);
      const k = r.game.kicks[r.game.kicks.length - 1];
      if (r.game.status === "won") setMsg({ success: `You won ${naira(r.game.payout ?? 0)} (${formatMult(r.game.mult)}).${jackpotNote(r)}` });
      else if (r.game.status === "lost") setMsg({ error: `Saved! The keeper went ${AIM[k!.dive]!.toLowerCase()}.` });
      else if (k) setMsg({ success: `GOAL! Keeper dived ${AIM[k.dive]!.toLowerCase()}. ${r.game.goals} in a row.` });
      else if (r.jackpot) setMsg({ success: jackpotNote(r).trim() });
    }
    setBusy(false);
  }

  const keeperX = last ? [18, 50, 82][last.dive]! : 50;
  const ballX = last ? [16, 50, 84][last.aim]! : 50;
  const board = (
    <>
      <div className="relative aspect-[2/1] w-full max-w-lg overflow-hidden rounded-xl bg-linear-to-b from-[#1e3a8a] to-[#166534]">
        <div className="absolute inset-x-[8%] top-[10%] h-[60%] rounded-t-sm border-4 border-b-0 border-white bg-[repeating-linear-gradient(90deg,rgba(255,255,255,.12)_0_2px,transparent_2px_14px),repeating-linear-gradient(0deg,rgba(255,255,255,.12)_0_2px,transparent_2px_14px)]" />
        <span className="absolute top-[30%] -translate-x-1/2 text-5xl transition-[left] duration-300" style={{ left: `${keeperX}%` }} aria-hidden>
          🧤
        </span>
        <span className={`absolute -translate-x-1/2 text-3xl transition-all duration-300 ${last ? "top-[22%]" : "top-[78%]"}`} style={{ left: `${last ? ballX : 50}%` }} aria-hidden>
          ⚽
        </span>
      </div>
      <div className="flex gap-1.5" aria-label="Kicks">
        {Array.from({ length: PENALTY_KICKS }, (_, i) => {
          const k = game?.kicks[i];
          return <span key={i} className={`size-4 rounded-full ${!k ? "bg-white/20" : k.aim !== k.dive ? "bg-success" : "bg-danger"}`} />;
        })}
      </div>
    </>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      {live ? (
        <>
          <span className="text-sm font-semibold">Shoot: {game!.goals ? `now ${formatMult(game!.mult)}, next goal ${formatMult(game!.next)}` : `first goal pays ${formatMult(game!.next)}`}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {AIM.map((a, i) => (
              <button key={a} type="button" disabled={busy} onClick={() => act(() => penaltyAction(i as 0 | 1 | 2))} className={ghostBtn}>
                {a}
              </button>
            ))}
          </div>
          <button type="button" disabled={busy || !game!.goals} onClick={() => act(() => penaltyAction("cash"))} className={playBtn}>
            {game!.goals ? `Cash out ${naira(Math.floor((game!.stake * game!.mult) / 100))}` : "Score first"}
          </button>
        </>
      ) : (
        <>
          <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <p className="m-0 text-xs text-muted">Five penalties. Pick a corner; if the keeper guesses wrong it&apos;s a goal and your winnings grow 1.5x. Cash out after any goal.</p>
          <button type="button" disabled={busy} onClick={() => act(() => cardStartAction("penalty", stake) as never)} className={playBtn}>
            {busy ? "Starting…" : "Start the shootout"}
          </button>
        </>
      )}
    </Panel>
  );
}

// ---------- Video Poker ----------

export function PokerGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: PokerView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [game, setGame] = useState<PokerView | null>(initial);
  const [held, setHeld] = useState<boolean[]>([false, false, false, false, false]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = game?.status === "open";
  const showing = game ? (live ? pokerHand(game.hand) : game.result) : null;

  async function deal() {
    setBusy(true);
    setMsg(null);
    setHeld([false, false, false, false, false]);
    const r = await cardStartAction("poker", stake);
    if (!r.ok) setMsg({ error: r.error });
    else {
      setGame(r.game as PokerView);
      setBalance(r.balance);
      if (r.jackpot) setMsg({ success: jackpotNote(r).trim() });
    }
    setBusy(false);
  }
  async function draw() {
    setBusy(true);
    setMsg(null);
    const r = await pokerDrawAction(held);
    if (!r.ok) setMsg({ error: r.error });
    else {
      setGame(r.game);
      setBalance(r.balance);
      setMsg(r.game.status === "won" ? { success: `${r.game.result}! You won ${naira(r.game.payout ?? 0)}.` } : { error: "No winning hand this time." });
    }
    setBusy(false);
  }

  const board = (
    <>
      <div className="flex flex-wrap justify-center gap-2">
        {(game?.hand ?? Array(5).fill(null)).map((c, i) => (
          <button
            key={i}
            type="button"
            disabled={!live || busy}
            onClick={() => setHeld((h) => h.map((x, j) => (j === i ? !x : x)))}
            className={`flex flex-col items-center gap-1 rounded-lg p-1 ${live && held[i] ? "bg-orange/30 ring-2 ring-orange" : ""}`}
            aria-pressed={live ? held[i] : undefined}
          >
            {c ? <PlayingCard card={c} /> : <PlayingCard back />}
            <span className={`text-[11px] font-extrabold ${live && held[i] ? "text-orange" : "text-transparent"}`}>HELD</span>
          </button>
        ))}
      </div>
      <span className="text-sm font-bold text-orange">{showing ?? (game ? "No winning hand" : "Deal to start")}</span>
    </>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      {live ? (
        <>
          <p className="m-0 text-sm text-muted">Tap the cards you want to keep, then draw once. Stake {naira(game!.stake)}.</p>
          <button type="button" disabled={busy} onClick={draw} className={playBtn}>
            {busy ? "Drawing…" : "Draw"}
          </button>
        </>
      ) : (
        <>
          <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <button type="button" disabled={busy} onClick={deal} className={playBtn}>
            {busy ? "Dealing…" : "Deal"}
          </button>
        </>
      )}
      <table className="w-full text-xs">
        <tbody>
          {POKER_HANDS.map((h, i) => (
            <tr key={h} className={showing === h ? "font-extrabold text-orange" : "text-muted"}>
              <td className="py-0.5">{h}</td>
              <td className="py-0.5 text-right tabular-nums">{formatMult(POKER_PAYS[i]!)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

// ---------- Dragon Tiger ----------

export function DragonTigerGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("500");
  const [bet, setBet] = useState<"dragon" | "tiger" | "tie">("dragon");
  const [cards, setCards] = useState<{ dragon: Card; tiger: Card; shown: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    setCards(null);
    const r = await playGameAction("dragon", stake, { bet });
    if (r.ok) {
      const c = r.result as { dragon: Card; tiger: Card };
      setCards({ ...c, shown: 1 });
      await sleep(600);
      setCards({ ...c, shown: 2 });
      await sleep(300);
      setBalance(r.balance);
      const who = c.dragon.r === c.tiger.r ? "Tie" : c.dragon.r > c.tiger.r ? "Dragon wins" : "Tiger wins";
      setMsg(r.payout > 0 ? { success: `${who}. You get ${naira(r.payout)}.${jackpotNote(r)}` } : { error: `${who}.${jackpotNote(r)}` });
    } else setMsg({ error: r.error });
    setBusy(false);
  }
  const side = (name: string, card: Card | undefined, show: boolean, colour: string) => (
    <div className="flex flex-col items-center gap-2">
      <span className={`text-lg font-extrabold tracking-widest ${colour}`}>{name}</span>
      {card && show ? <PlayingCard card={card} big /> : <PlayingCard back big />}
    </div>
  );
  const board = (
    <div className="flex items-center gap-8">
      {side("🐉 DRAGON", cards?.dragon, (cards?.shown ?? 0) >= 1, "text-red-400")}
      <span className="text-2xl font-extrabold text-gray-400">VS</span>
      {side("🐯 TIGER", cards?.tiger, (cards?.shown ?? 0) >= 2, "text-yellow-400")}
    </div>
  );
  return (
    <Panel board={board} balance={balance} msg={msg}>
      <StakeBox value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Your bet">
        {([["dragon", "🐉 Dragon", "2x"], ["tie", "Tie", "12x"], ["tiger", "🐯 Tiger", "2x"]] as const).map(([k, label, pays]) => (
          <button key={k} type="button" onClick={() => setBet(k)} aria-pressed={bet === k} className={`flex h-14 flex-col items-center justify-center rounded-lg border text-sm font-bold ${bet === k ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {label}
            <span className="text-xs font-normal">{pays}</span>
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">One card each; the higher card wins (ace is low). On a tie, Dragon and Tiger bets get half the stake back.</p>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Dealing…" : "Deal"}
      </button>
    </Panel>
  );
}
