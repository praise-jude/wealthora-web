"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FaGift, FaTrophy } from "react-icons/fa6";
import { claimLoginAction, freeSpinAction } from "@/app/actions/games";
import { formatMult, WHEEL } from "@/lib/games";
import type { BigWin, LoginCalendar, SpinStatus, TournamentRow } from "@/server/extras";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
/** Round SVG coordinates so the server and the browser write exactly the same numbers. */
const f2 = (n: number) => n.toFixed(2);
const GAME: Record<string, string> = {
  dice: "Dice", plinko: "Plinko", wheel: "Wheel", mines: "Mines", keno: "Keno", slots: "Slots", race: "Horse Racing", coin: "Heads or Tails", roulette: "Roulette",
  hilo: "Hi-Lo", blackjack: "Blackjack", baccarat: "Baccarat", scratch: "Scratch Card", penalty: "Penalty Shootout", lucky6: "Lucky 6", poker: "Video Poker", whot: "Naija Whot!", greyhounds: "Virtual Greyhounds", horses: "Virtual Horse Racing", cup: "Nations Cup", keno80: "Keno 80", dragon: "Dragon Tiger", livewheel: "Live Wheel", jet: "Jet", danfo: "Danfo Rush", ludo: "Ludo Race", ayo: "Ayo Showdown", specials: "Specials", tennis: "Virtual Tennis", boxing: "Virtual Boxing", instant: "Instant Virtuals", lotto90: "Lotto 5/90", basketball: "Virtual Basketball", rocket: "Rocket", virtual: "Virtual Football", sports: "Sports", jackpot: "the JACKPOT",
};

/** The jackpot as a big number. */
export function JackpotBanner({ amount }: { amount: number }) {
  if (!amount) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-linear-to-r from-orange to-[#b45309] p-5 text-white shadow-card">
      <div className="flex flex-col">
        <span className="text-xs font-extrabold tracking-[.16em]">GAMES JACKPOT</span>
        <span className="text-[clamp(28px,5vw,44px)] font-extrabold tabular-nums leading-tight">{naira(amount)}</span>
      </div>
      <span className="max-w-xs text-sm text-white/90">Every play of ₦100 or more in the games is a chance to win it all. It grows with every stake.</span>
    </div>
  );
}

/** A scrolling line of recent big wins. */
export function BigWinsTicker({ wins }: { wins: BigWin[] }) {
  if (!wins.length) return null;
  const items = wins.map((w, i) => (
    <span key={i} className="mx-6 inline-flex items-center gap-1.5 whitespace-nowrap">
      🏆 <strong>{w.name}</strong> won <strong className="text-orange">{naira(w.amount)}</strong> on {GAME[w.game] ?? w.game}
      {w.mult && w.game !== "virtual" && w.game !== "sports" && w.game !== "basketball" && w.game !== "greyhounds" && w.game !== "horses" && w.game !== "ludo" && w.game !== "ayo" && w.game !== "cup" && w.game !== "tennis" && w.game !== "boxing" && w.game !== "instant" ? ` (${formatMult(w.mult)})` : ""}
    </span>
  ));
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-card py-2.5 text-sm" aria-label="Recent big wins">
      <div className="flex w-max animate-[ticker_60s_linear_infinite] hover:[animation-play-state:paused]">
        <span>{items}</span>
        <span aria-hidden>{items}</span>
      </div>
    </div>
  );
}

/** Daily free spin of the wheel. */
export function FreeSpinCard({ status }: { status: SpinStatus }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [turn, setTurn] = useState(0);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  if (!status.on) return null;
  const seg = 360 / WHEEL.length;
  const done = status.spunToday;

  async function spin() {
    setBusy(true);
    setMsg(null);
    const r = await freeSpinAction();
    if (r.ok) {
      setTurn((t) => t - (t % 360) + 360 * 5 + (360 - (r.segment * seg + seg / 2)));
      await new Promise((res) => setTimeout(res, 3_100));
      setMsg(r.reward > 0 ? { success: `You won a ${naira(r.reward)} free bet! Use it in your bet slip within 7 days.` } : { error: "No prize this time. Come back tomorrow for another free spin!" });
      router.refresh();
    } else setMsg({ error: r.error });
    setBusy(false);
  }
  const colours: Record<number, string> = { 0: "#374151", 120: "#2563eb", 150: "#16a34a", 200: "#9333ea", 600: "#f97316" };
  return (
    <div className="flex flex-wrap items-center gap-5 rounded-2xl border border-line bg-card p-5">
      <div className="relative w-28 shrink-0">
        <span className="absolute -top-2 left-1/2 z-10 -translate-x-1/2 text-orange" aria-hidden>
          ▼
        </span>
        <svg viewBox="-50 -50 100 100" className="h-auto w-full" aria-hidden>
          <g style={{ transform: `rotate(${turn}deg)`, transition: busy ? "transform 3s cubic-bezier(.15,.85,.25,1)" : "none" }}>
            {WHEEL.map((m, i) => {
              const a0 = ((i * seg - 90) * Math.PI) / 180, a1 = (((i + 1) * seg - 90) * Math.PI) / 180;
              return <path key={i} d={`M0,0 L${f2(48 * Math.cos(a0))},${f2(48 * Math.sin(a0))} A48,48 0 0,1 ${f2(48 * Math.cos(a1))},${f2(48 * Math.sin(a1))} Z`} fill={colours[m]} stroke="#000" strokeWidth={0.8} />;
            })}
          </g>
          <circle r={8} fill="#000" />
        </svg>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex items-center gap-2 text-lg font-extrabold">
          <FaGift className="text-orange" aria-hidden /> Daily free spin
        </span>
        <span className="text-sm text-body">
          Spin once a day for a free bet of up to {naira(status.base * 6)}.{" "}
          {!status.eligible && "Make your first deposit to unlock it."}
        </span>
        {msg?.success && <span className="text-sm font-semibold text-success">{msg.success}</span>}
        {msg?.error && <span className="text-sm text-danger">{msg.error}</span>}
        {done && !msg && <span className="text-sm text-muted">{done.reward > 0 ? `Today you won a ${naira(done.reward)} free bet.` : "No prize today."} Next spin tomorrow.</span>}
        {!done && status.eligible && (
          <button type="button" disabled={busy} onClick={spin} className="h-10 w-fit rounded-full bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
            {busy ? "Spinning…" : "Spin free"}
          </button>
        )}
      </div>
    </div>
  );
}

/** This week's games tournament. */
export function TournamentCard({ rows, prizes, endsAt, me }: { rows: TournamentRow[]; prizes: number[]; endsAt: string; me: string }) {
  if (!prizes.some((p) => p > 0)) return null;
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 text-lg font-extrabold">
          <FaTrophy className="text-orange" aria-hidden /> Weekly games tournament
        </span>
        <span className="text-xs text-muted">Ends {endsAt}</span>
      </div>
      <p className="m-0 text-sm text-body">
        The biggest win multiplier this week (stake ₦200 or more) takes {naira(prizes[0]!)}
        {prizes[1] ? `, 2nd ${naira(prizes[1])}` : ""}
        {prizes[2] ? `, 3rd ${naira(prizes[2])}` : ""}. Prizes go straight to your wallet on Monday.
      </p>
      {rows.length === 0 ? (
        <p className="m-0 text-sm text-muted">No entries yet this week. Win big to take the lead!</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
          {rows.map((r, i) => (
            <li key={r.userId} className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm ${r.userId === me ? "bg-orange-tint font-bold" : "bg-field"}`}>
              <span>
                <span className="mr-3 inline-block w-5 text-muted">{i + 1}</span>
                {r.userId === me ? "You" : r.name} <span className="text-xs text-muted">· {GAME[r.game] ?? r.game}</span>
              </span>
              <span className="flex items-center gap-3">
                <strong className="tabular-nums">{formatMult(r.mult)}</strong>
                {prizes[i] ? <span className="text-xs text-success">{naira(prizes[i]!)}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The 7-day login calendar: claim today's free bet; the reward grows with the streak. */
export function LoginCalendarCard({ cal }: { cal: LoginCalendar }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  if (!cal.on) return null;
  async function claim() {
    setBusy(true);
    setMsg(null);
    const r = await claimLoginAction();
    setMsg(r.ok ? { success: `Day ${r.day}: a ${naira(r.reward)} free bet is yours. Use it within 7 days.` } : { error: r.error });
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="flex items-center gap-2 text-lg font-extrabold">
          <FaGift className="text-orange" aria-hidden /> Daily login rewards
        </span>
        <span className="text-xs text-muted">Come back every day. Miss a day and it starts again.</span>
      </div>
      <ol className="m-0 grid list-none grid-cols-7 gap-1.5 p-0">
        {cal.rewards.map((r, i) => {
          const day = i + 1;
          const done = cal.claimedToday ? day <= cal.day : day < cal.day;
          const today = day === cal.day && !cal.claimedToday;
          return (
            <li
              key={day}
              className={`flex flex-col items-center gap-0.5 rounded-lg border px-1 py-2 text-center ${done ? "border-success/40 bg-success-tint" : today ? "border-orange bg-orange-tint" : "border-line bg-field"}`}
            >
              <span className="text-[10px] font-bold uppercase text-muted">Day {day}</span>
              <span className={`text-xs font-extrabold sm:text-sm ${day === 7 ? "text-orange" : ""}`}>{naira(r)}</span>
              <span className="text-[10px]">{done ? "✓" : day === 7 ? "🎁" : ""}</span>
            </li>
          );
        })}
      </ol>
      {msg?.success && <span className="text-sm font-semibold text-success">{msg.success}</span>}
      {msg?.error && <span className="text-sm text-danger">{msg.error}</span>}
      {!cal.eligible ? (
        <span className="text-sm text-muted">Make your first deposit to unlock daily rewards.</span>
      ) : cal.claimedToday ? (
        !msg && <span className="text-sm text-muted">Today&apos;s reward is claimed. Come back tomorrow for day {(cal.day % 7) + 1}.</span>
      ) : (
        <button type="button" disabled={busy} onClick={claim} className="h-10 w-fit rounded-full bg-orange px-6 text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
          {busy ? "Claiming…" : `Claim day ${cal.day}: ${naira(cal.rewards[cal.day - 1]!)} free bet`}
        </button>
      )}
    </div>
  );
}
