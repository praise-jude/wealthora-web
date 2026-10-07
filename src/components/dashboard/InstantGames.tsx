"use client";

import { useEffect, useState, type ReactNode } from "react";
import { FaBomb, FaGem } from "react-icons/fa6";
import { minesCashOutAction, minesRevealAction, minesStartAction, playGameAction } from "@/app/actions/games";
import {
  COIN_MULT, diceChance, diceMultiplier, formatMult, KENO_NUMBERS, KENO_PAYS, MINES_TILES, minesMultiplier, PLINKO_RISK, PLINKO_ROWS, RACE_CARD_MS, raceCard, raceCardAt,
  SLOT_SYMBOLS, SLOT_THREE, SLOT_TWO_CHERRIES, WHEEL,
} from "@/lib/games";
import type { GameResult, MinesView } from "@/server/games";

type Limits = { minStake: number; maxStake: number };
type Msg = { error?: string; success?: string } | null;

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Round SVG coordinates so the server and the browser write exactly the same numbers. */
const f2 = (n: number) => n.toFixed(2);
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const playBtn = "h-12 w-full rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const outcome = (r: GameResult & { jackpot?: number }): Msg => {
  if (!r.ok) return { error: r.error };
  if (r.jackpot) return { success: `🎉 JACKPOT! ${naira(r.jackpot)} added to your wallet.${r.payout > 0 ? ` Plus ${naira(r.payout)} from this play.` : ""}` };
  return r.payout > 0 ? { success: `You won ${naira(r.payout)} (${formatMult(r.mult)}).` } : { error: "No win this time." };
};

/** Board on the left, controls on the right (stacked on phones). */
function Layout({ board, children, balance, msg }: { board: ReactNode; children: ReactNode; balance: number; msg: Msg }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-h-72 min-w-0 flex-col items-center justify-center gap-3 rounded-2xl bg-black p-4 text-white">{board}</div>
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
        <p className="m-0 text-xs leading-relaxed text-muted">Real money from your wallet. Results come from the site&apos;s own random-number system. 18+ only.</p>
      </div>
    </div>
  );
}

function Stake({ value, onChange, limits, disabled }: { value: string; onChange: (v: string) => void; limits: Limits; disabled?: boolean }) {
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

// ---------- Dice ----------

export function DiceGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [target, setTarget] = useState(50);
  const [over, setOver] = useState(false);
  const [roll, setRoll] = useState<{ value: number; won: boolean } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("dice", stake, { target, over });
    if (r.ok) {
      setRoll({ value: r.result.roll as number, won: r.payout > 0 });
      setBalance(r.balance);
    }
    setMsg(outcome(r));
    setBusy(false);
  }

  const board = (
    <>
      <span aria-live="polite" className={`text-6xl font-extrabold tabular-nums ${roll ? (roll.won ? "text-success" : "text-danger") : "text-gray-500"}`}>
        {roll ? (roll.value / 100).toFixed(2) : "--.--"}
      </span>
      <div className="relative mt-4 h-3 w-full max-w-md rounded-full bg-danger/60">
        <div className="absolute inset-y-0 rounded-full bg-success" style={over ? { left: `${target}%`, right: 0 } : { left: 0, width: `${target}%` }} />
        {roll && <span className="absolute -top-2 size-7 -translate-x-1/2 rounded-full border-4 border-black bg-white" style={{ left: `${roll.value / 100}%` }} aria-hidden />}
      </div>
      <span className="text-sm text-gray-300">
        Win if the roll is {over ? "over" : "under"} {target}.00
      </span>
    </>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Roll under or over">
        {[false, true].map((o) => (
          <button key={String(o)} type="button" onClick={() => setOver(o)} aria-pressed={over === o} className={`h-10 rounded-lg border text-sm font-bold ${over === o ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            Roll {o ? "over" : "under"}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-xs font-semibold">
        Target: {target}
        <input type="range" min={2} max={98} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="accent-orange" />
      </label>
      <div className="grid grid-cols-2 gap-2 text-center text-xs text-muted">
        <span className="rounded-lg bg-field p-2">
          Win chance <strong className="block text-base text-ink">{(diceChance(target, over) / 100).toFixed(2)}%</strong>
        </span>
        <span className="rounded-lg bg-field p-2">
          Pays <strong className="block text-base text-ink">{formatMult(diceMultiplier(target, over))}</strong>
        </span>
      </div>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Rolling…" : "Roll"}
      </button>
    </Layout>
  );
}

// ---------- Plinko ----------

const PW = 360, PH = 300, GAP = PW / (PLINKO_ROWS + 2);
/** Where the ball is after `step` rows of `path` (x, y in board units). */
const ballAt = (path: number[], step: number) => {
  const rights = path.slice(0, step).reduce((a, b) => a + b, 0);
  return { x: PW / 2 + (rights - step / 2) * GAP, y: 18 + step * ((PH - 50) / PLINKO_ROWS) };
};

export function PlinkoGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [ball, setBall] = useState<{ path: number[]; step: number; slot: number } | null>(null);
  const [risk, setRisk] = useState<"low" | "medium" | "high">("low");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const slots = PLINKO_RISK[risk];

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("plinko", stake, { risk });
    if (r.ok) {
      const path = r.result.path as number[];
      for (let s = 0; s <= PLINKO_ROWS; s++) {
        setBall({ path, step: s, slot: r.result.slot as number });
        await sleep(170);
      }
      setBalance(r.balance);
    }
    setMsg(outcome(r));
    setBusy(false);
  }

  const pos = ball ? ballAt(ball.path, ball.step) : null;
  const board = (
    <svg viewBox={`0 0 ${PW} ${PH}`} className="h-auto w-full max-w-md" role="img" aria-label="Plinko board">
      {Array.from({ length: PLINKO_ROWS }, (_, row) =>
        Array.from({ length: row + 3 }, (_, i) => (
          <circle key={`${row}-${i}`} cx={PW / 2 + (i - (row + 2) / 2) * GAP} cy={30 + row * ((PH - 50) / PLINKO_ROWS)} r={3} className="fill-white/50" />
        )),
      )}
      {slots.map((m, i) => {
        const x = PW / 2 + (i - PLINKO_ROWS / 2) * GAP;
        const hit = ball?.step === PLINKO_ROWS && ball.slot === i;
        return (
          <g key={i}>
            <rect x={x - GAP / 2 + 2} y={PH - 30} width={GAP - 4} height={24} rx={5} className={hit ? "fill-orange" : m >= 200 ? "fill-orange/50" : m >= 100 ? "fill-success/40" : "fill-white/15"} />
            <text x={x} y={PH - 14} textAnchor="middle" className="fill-white text-[10px] font-bold">
              {(m / 100).toFixed(m % 10 ? 2 : m % 100 ? 1 : 0)}x
            </text>
          </g>
        );
      })}
      {pos && <circle cx={pos.x} cy={pos.y} r={8} className="fill-orange transition-all duration-150" />}
    </svg>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Risk">
        {(["low", "medium", "high"] as const).map((k) => (
          <button key={k} type="button" disabled={busy} onClick={() => setRisk(k)} aria-pressed={risk === k} className={`h-10 rounded-lg border text-sm font-bold capitalize ${risk === k ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {k}
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">The ball bounces left or right at every peg. The edges pay most: up to {formatMult(slots[0]!)} on {risk} risk.</p>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Dropping…" : "Drop ball"}
      </button>
    </Layout>
  );
}

// ---------- Wheel ----------

const COLORS: Record<number, string> = { 0: "#374151", 120: "#2563eb", 150: "#16a34a", 200: "#9333ea", 600: "#f97316" };

export function WheelGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [turn, setTurn] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const seg = 360 / WHEEL.length;

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("wheel", stake, {});
    if (r.ok) {
      // Spin at least 4 full turns, stopping with the winning segment under the pointer at the top.
      const want = 360 - ((r.result.segment as number) * seg + seg / 2);
      setTurn((t) => t - (t % 360) + 360 * 5 + want);
      await sleep(3_200);
      setBalance(r.balance);
    }
    setMsg(outcome(r));
    setBusy(false);
  }

  const R = 140;
  const arc = (i: number) => {
    const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
    return `M0,0 L${f2(R * Math.cos(a0))},${f2(R * Math.sin(a0))} A${R},${R} 0 0,1 ${f2(R * Math.cos(a1))},${f2(R * Math.sin(a1))} Z`;
  };
  const board = (
    <div className="relative w-full max-w-xs">
      <span className="absolute -top-1 left-1/2 z-10 -translate-x-1/2 text-3xl text-orange" aria-hidden>
        ▼
      </span>
      <svg viewBox="-150 -150 300 300" className="h-auto w-full" role="img" aria-label="Wheel">
        <g style={{ transform: `rotate(${turn}deg)`, transition: busy ? "transform 3s cubic-bezier(.15,.85,.25,1)" : "none" }}>
          {WHEEL.map((m, i) => (
            <g key={i}>
              <path d={arc(i)} fill={COLORS[m]} stroke="#000" strokeWidth={2} />
              <text
                x={0}
                y={-R + 24}
                textAnchor="middle"
                transform={`rotate(${i * seg + seg / 2})`}
                className="fill-white text-[11px] font-bold"
              >
                {m ? `${m / 100}x` : "0"}
              </text>
            </g>
          ))}
        </g>
        <circle r={22} className="fill-black" />
      </svg>
    </div>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="flex flex-wrap gap-1.5 text-xs">
        {[600, 200, 150, 120, 0].map((m) => (
          <span key={m} className="rounded-full px-2.5 py-1 font-bold text-white" style={{ background: COLORS[m] }}>
            {m ? `${m / 100}x` : "0x"} · {WHEEL.filter((w) => w === m).length}/20
          </span>
        ))}
      </div>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Spinning…" : "Spin"}
      </button>
    </Layout>
  );
}

// ---------- Mines ----------

export function MinesGame({ balance: start, limits, initial }: { balance: number; limits: Limits; initial: MinesView | null }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [mines, setMines] = useState(3);
  const [game, setGame] = useState<MinesView | null>(initial);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);
  const live = game?.status === "open";

  async function act(fn: () => Promise<{ ok: true; game: MinesView; balance: number } | { ok: false; error: string }>) {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    if (!r.ok) setMsg({ error: r.error });
    else {
      setGame(r.game);
      setBalance(r.balance);
      if (r.game.status === "won") setMsg({ success: `Cashed out at ${formatMult(r.game.mult)}: you won ${naira(r.game.payout ?? 0)}.` });
      if (r.game.status === "lost") setMsg({ error: "Boom! You hit a mine." });
    }
    setBusy(false);
  }

  const board = (
    <div className="grid w-full max-w-sm grid-cols-5 gap-2">
      {Array.from({ length: MINES_TILES }, (_, t) => {
        const safe = game?.revealed.includes(t) && !game.minesAt?.includes(t);
        const mine = game?.minesAt?.includes(t);
        const hit = mine && game?.revealed.includes(t);
        return (
          <button
            key={t}
            type="button"
            disabled={!live || busy || game?.revealed.includes(t)}
            onClick={() => act(() => minesRevealAction(t))}
            aria-label={safe ? "Safe" : mine ? "Mine" : `Tile ${t + 1}`}
            className={`flex aspect-square items-center justify-center rounded-lg text-2xl transition-colors ${
              hit ? "bg-danger text-white" : safe ? "bg-success/30 text-success" : mine ? "bg-white/10 text-danger" : live ? "bg-white/15 hover:bg-white/25" : "bg-white/10"
            }`}
          >
            {safe ? <FaGem aria-hidden /> : mine ? <FaBomb aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      {live ? (
        <>
          <div className="grid grid-cols-2 gap-2 text-center text-xs text-muted">
            <span className="rounded-lg bg-field p-2">
              Now <strong className="block text-base text-ink">{game!.revealed.length ? formatMult(game!.mult) : "–"}</strong>
            </span>
            <span className="rounded-lg bg-field p-2">
              Next tile <strong className="block text-base text-ink">{formatMult(game!.next)}</strong>
            </span>
          </div>
          <button type="button" disabled={busy || !game!.revealed.length} onClick={() => act(minesCashOutAction)} className={playBtn}>
            {game!.revealed.length ? `Cash out ${naira(Math.floor((game!.stake * game!.mult) / 100))}` : "Pick a tile"}
          </button>
          <span className="text-xs text-muted">
            Stake {naira(game!.stake)} · {game!.mines} mine{game!.mines === 1 ? "" : "s"}
          </span>
        </>
      ) : (
        <>
          <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
          <label className="flex flex-col gap-1 text-xs font-semibold">
            Mines: {mines} <span className="font-normal text-muted">(more mines, bigger multipliers; first safe tile pays {formatMult(minesMultiplier(mines, 1))})</span>
            <input type="range" min={1} max={24} value={mines} onChange={(e) => setMines(Number(e.target.value))} className="accent-orange" />
          </label>
          <button type="button" disabled={busy} onClick={() => act(() => minesStartAction(stake, mines))} className={playBtn}>
            {busy ? "Starting…" : "Start game"}
          </button>
        </>
      )}
    </Layout>
  );
}

// ---------- Keno ----------

export function KenoGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [picks, setPicks] = useState<number[]>([]);
  const [drawn, setDrawn] = useState<number[]>([]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  function toggle(n: number) {
    setDrawn([]);
    setPicks((p) => (p.includes(n) ? p.filter((x) => x !== n) : p.length < 10 ? [...p, n] : p));
  }
  function lucky() {
    const all = Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1).sort(() => Math.random() - 0.5);
    setDrawn([]);
    setPicks(all.slice(0, picks.length || 5));
  }
  async function play() {
    setBusy(true);
    setMsg(null);
    setDrawn([]);
    const r = await playGameAction("keno", stake, { picks });
    if (r.ok) {
      const d = r.result.drawn as number[];
      // Reveal the 10 numbers one by one.
      for (let i = 1; i <= d.length; i++) {
        setDrawn(d.slice(0, i));
        await sleep(160);
      }
      setBalance(r.balance);
      setMsg(r.payout > 0 ? { success: `${r.result.hits} hits! You won ${naira(r.payout)} (${formatMult(r.mult)}).` } : { error: `${r.result.hits} hit${r.result.hits === 1 ? "" : "s"}. No win this time.` });
    } else setMsg({ error: r.error });
    setBusy(false);
  }

  const pays = KENO_PAYS[picks.length] ?? {};
  const board = (
    <div className="grid w-full max-w-md grid-cols-8 gap-1.5">
      {Array.from({ length: KENO_NUMBERS }, (_, i) => i + 1).map((n) => {
        const mine = picks.includes(n), hit = drawn.includes(n);
        return (
          <button
            key={n}
            type="button"
            disabled={busy}
            onClick={() => toggle(n)}
            aria-pressed={mine}
            className={`flex aspect-square items-center justify-center rounded-lg text-sm font-bold transition-colors ${
              mine && hit ? "bg-success text-white ring-2 ring-white" : hit ? "bg-white/30 text-white" : mine ? "bg-orange text-white" : "bg-white/10 text-gray-300 hover:bg-white/20"
            }`}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold">{picks.length} of 10 numbers picked</span>
        <span className="flex gap-2">
          <button type="button" onClick={lucky} disabled={busy} className="font-semibold text-orange">
            Lucky dip
          </button>
          <button type="button" onClick={() => (setPicks([]), setDrawn([]))} disabled={busy} className="text-muted">
            Clear
          </button>
        </span>
      </div>
      {picks.length > 0 && (
        <div className="flex flex-wrap gap-1.5 text-xs">
          {Object.entries(pays).map(([hits, m]) => (
            <span key={hits} className="rounded-full bg-field px-2.5 py-1">
              {hits} hit{hits === "1" ? "" : "s"} <strong>{formatMult(m)}</strong>
            </span>
          ))}
        </div>
      )}
      <button type="button" disabled={busy || picks.length === 0} onClick={play} className={playBtn}>
        {busy ? "Drawing…" : picks.length ? "Draw 10 numbers" : "Pick 1 to 10 numbers"}
      </button>
    </Layout>
  );
}

// ---------- Slots ----------

export function SlotsGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [reels, setReels] = useState([6, 6, 6]);
  const [spinning, setSpinning] = useState([false, false, false]);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    setSpinning([true, true, true]);
    const timer = setInterval(() => setReels(() => [0, 1, 2].map(() => Math.floor(Math.random() * SLOT_SYMBOLS.length))), 80);
    const r = await playGameAction("slots", stake, {});
    await sleep(600);
    clearInterval(timer);
    if (r.ok) {
      const final = r.result.reels as number[];
      // Stop the reels left to right.
      for (let i = 0; i < 3; i++) {
        setReels((cur) => cur.map((v, j) => (j <= i ? final[j]! : v)));
        setSpinning((cur) => cur.map((v, j) => (j <= i ? false : v)));
        await sleep(350);
      }
      setBalance(r.balance);
    } else setSpinning([false, false, false]);
    setMsg(outcome(r));
    setBusy(false);
  }

  const board = (
    <>
      <div className="flex gap-3 rounded-2xl border-4 border-orange bg-white/5 p-4">
        {reels.map((v, i) => (
          <span key={i} className={`flex size-20 items-center justify-center rounded-xl bg-white text-5xl sm:size-24 ${spinning[i] ? "blur-[1px]" : ""}`} aria-hidden>
            {SLOT_SYMBOLS[v]}
          </span>
        ))}
      </div>
      <span className="sr-only" aria-live="polite">
        {busy ? "Spinning" : reels.map((v) => SLOT_SYMBOLS[v]).join(" ")}
      </span>
    </>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-2 gap-1 text-xs">
        {SLOT_SYMBOLS.map((sym, i) => (
          <span key={i} className="flex justify-between rounded-md bg-field px-2 py-1">
            <span>{sym.repeat(3)}</span>
            <strong>{formatMult(SLOT_THREE[i]!)}</strong>
          </span>
        ))}
        <span className="flex justify-between rounded-md bg-field px-2 py-1">
          <span>🍒🍒 any</span>
          <strong>{formatMult(SLOT_TWO_CHERRIES)}</strong>
        </span>
      </div>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Spinning…" : "Spin"}
      </button>
    </Layout>
  );
}

// ---------- Horse Racing ----------

export function RaceGame({ balance: start, limits, serverNow }: { balance: number; limits: Limits; serverNow: number }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  // The card follows the server clock; it moves on every 20 seconds while nobody is racing.
  const [card, setCard] = useState(raceCardAt(serverNow));
  const [horse, setHorse] = useState(0);
  const [race, setRace] = useState<{ card: number; order: number[]; t: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const skew = serverNow - Date.now();
    const id = setInterval(() => {
      if (!busy) setCard(raceCardAt(Date.now() + skew));
    }, 1_000);
    return () => clearInterval(id);
  }, [serverNow, busy]);

  const runners = raceCard(race?.card ?? card);
  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("race", stake, { card, horse });
    if (r.ok) {
      const order = r.result.order as number[];
      for (let t = 0; t <= 40; t++) {
        setRace({ card, order, t });
        await sleep(90);
      }
      setBalance(r.balance);
      setMsg(r.payout > 0 ? { success: `${runners[horse]!.name} won! You won ${naira(r.payout)}.` } : { error: `${runners[order[0]!]!.name} won. ${runners[horse]!.name} finished ${order.indexOf(horse) + 1}${["st", "nd", "rd"][order.indexOf(horse)] ?? "th"}.` });
    } else setMsg({ error: r.error });
    setBusy(false);
  }

  // Lane progress: the winner arrives at t=40; the rest stop behind in finishing order.
  const progress = (i: number) => {
    if (!race) return 0;
    const place = race.order.indexOf(i);
    const end = 100 - place * 7;
    const wobble = Math.sin((race.t + i * 3) / 2.5) * 2;
    return Math.max(0, Math.min(end, (race.t / 40) * end + (race.t < 40 ? wobble : 0)));
  };
  const board = (
    <div className="flex w-full max-w-xl flex-col gap-2">
      {runners.map((r, i) => (
        <div key={i} className="relative h-9 overflow-hidden rounded-md bg-[#14532d]">
          <span className="absolute inset-y-0 right-3 w-0.5 bg-white/70" aria-hidden />
          <span className="absolute top-1/2 -translate-y-1/2 -scale-x-100 text-2xl transition-[left] duration-100" style={{ left: `calc(${progress(i)}% * 0.88)` }} aria-hidden>
            🏇
          </span>
          <span className="absolute left-12 top-1/2 -translate-y-1/2 text-xs font-bold" style={{ color: r.colour }}>
            {i + 1}. {r.name}
          </span>
        </div>
      ))}
      <span className="text-center text-xs text-gray-400">{race && race.t >= 40 ? `Winner: ${runners[race.order[0]!]!.name}` : `Race ${card % 10_000} · new card every ${RACE_CARD_MS / 1000}s`}</span>
    </div>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0" disabled={busy}>
        <legend className="mb-1 p-0 text-xs font-semibold">Pick the winner</legend>
        {raceCard(card).map((r, i) => (
          <label key={i} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${horse === i ? "border-orange bg-orange-tint" : "border-line"}`}>
            <span className="flex items-center gap-2">
              <input type="radio" name="horse" checked={horse === i} onChange={() => setHorse(i)} className="accent-orange" />
              <span className="size-3 rounded-full" style={{ background: r.colour }} aria-hidden />
              {r.name}
            </span>
            <strong className="tabular-nums">{formatMult(r.odds)}</strong>
          </label>
        ))}
      </fieldset>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Racing…" : "Start the race"}
      </button>
    </Layout>
  );
}

// ---------- Heads or Tails ----------

export function CoinGame({ balance: start, limits }: { balance: number; limits: Limits }) {
  const [balance, setBalance] = useState(start);
  const [stake, setStake] = useState("100");
  const [side, setSide] = useState<"heads" | "tails">("heads");
  const [face, setFace] = useState<"heads" | "tails">("heads");
  const [turns, setTurns] = useState(0);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("coin", stake, { side });
    if (r.ok) {
      const landed = r.result.landed as "heads" | "tails";
      // Spin a few times and land on the right face (even half-turns = heads up).
      setTurns((t) => t + 10 + ((landed === "heads") === (t % 2 === 0) ? 0 : 1));
      await sleep(1_400);
      setFace(landed);
      setBalance(r.balance);
    }
    setMsg(outcome(r));
    setBusy(false);
  }

  const board = (
    <>
      <div
        className="flex size-40 items-center justify-center rounded-full border-8 border-yellow-600 bg-yellow-400 text-4xl font-extrabold text-yellow-900 shadow-[0_0_40px_rgba(250,204,21,.4)]"
        style={{ transform: `rotateY(${turns * 180}deg)`, transition: busy ? "transform 1.4s cubic-bezier(.2,.7,.3,1)" : "none" }}
        aria-live="polite"
      >
        <span style={{ transform: `rotateY(${turns * 180}deg)` }}>{busy ? "" : face === "heads" ? "H" : "T"}</span>
      </div>
      <span className="text-sm text-gray-300">{busy ? "Flipping…" : `Landed ${face}`}</span>
    </>
  );
  return (
    <Layout board={board} balance={balance} msg={msg}>
      <Stake value={stake} onChange={setStake} limits={limits} disabled={busy} />
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Your call">
        {(["heads", "tails"] as const).map((s) => (
          <button key={s} type="button" onClick={() => setSide(s)} aria-pressed={side === s} className={`h-12 rounded-lg border text-sm font-bold capitalize ${side === s ? "border-orange bg-orange-tint text-ink" : "border-line text-muted"}`}>
            {s}
          </button>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">Call it right to win {formatMult(COIN_MULT)} your stake.</p>
      <button type="button" disabled={busy} onClick={play} className={playBtn}>
        {busy ? "Flipping…" : "Flip the coin"}
      </button>
    </Layout>
  );
}
