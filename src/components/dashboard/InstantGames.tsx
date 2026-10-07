"use client";

import { useState, type ReactNode } from "react";
import { FaBomb, FaGem } from "react-icons/fa6";
import { minesCashOutAction, minesRevealAction, minesStartAction, playGameAction } from "@/app/actions/games";
import { diceChance, diceMultiplier, formatMult, MINES_TILES, minesMultiplier, PLINKO_ROWS, PLINKO_SLOTS, WHEEL } from "@/lib/games";
import type { GameResult, MinesView } from "@/server/games";

type Limits = { minStake: number; maxStake: number };
type Msg = { error?: string; success?: string } | null;

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const playBtn = "h-12 w-full rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const outcome = (r: GameResult): Msg => (!r.ok ? { error: r.error } : r.payout > 0 ? { success: `You won ${naira(r.payout)} (${formatMult(r.mult)}).` } : { error: "No win this time." });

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
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState(false);

  async function play() {
    setBusy(true);
    setMsg(null);
    const r = await playGameAction("plinko", stake, {});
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
      {PLINKO_SLOTS.map((m, i) => {
        const x = PW / 2 + (i - PLINKO_ROWS / 2) * GAP;
        const hit = ball?.step === PLINKO_ROWS && ball.slot === i;
        return (
          <g key={i}>
            <rect x={x - GAP / 2 + 2} y={PH - 30} width={GAP - 4} height={24} rx={5} className={hit ? "fill-orange" : m >= 200 ? "fill-orange/50" : m >= 100 ? "fill-success/40" : "fill-white/15"} />
            <text x={x} y={PH - 14} textAnchor="middle" className="fill-white text-[10px] font-bold">
              {(m / 100).toFixed(m % 100 ? 1 : 0)}x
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
      <p className="m-0 text-xs text-muted">The ball bounces left or right at every peg. The edges pay most: up to 5.6x.</p>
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
    return `M0,0 L${R * Math.cos(a0)},${R * Math.sin(a0)} A${R},${R} 0 0,1 ${R * Math.cos(a1)},${R * Math.sin(a1)} Z`;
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
