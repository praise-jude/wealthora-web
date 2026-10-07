"use client";

import { useEffect, useState } from "react";
import { PLAY_MS, type VResult } from "@/lib/virtual";

/**
 * A virtual match you can watch: 22 players on a pitch, the ball moving between them, and attacks that end in the goals of the
 * simulated result, at their minutes. Everything is worked out from the clock and the result, so it looks the same on every
 * device; nothing here can change the result. Home (orange) attacks right, away (blue) attacks left.
 */
const W = 100, H = 64;
// 4-4-2, as (x, y) on a 100×64 pitch, home side. Away mirrors it.
const SHAPE: [number, number][] = [[5, 32], [20, 10], [18, 25], [18, 39], [20, 54], [38, 10], [36, 25], [36, 39], [38, 54], [50, 24], [50, 40]];

/** Small seeded random number, the same everywhere for the same inputs. */
const hash = (a: number, b: number) => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  return ((x >>> 0) % 10_000) / 10_000;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Where the ball is at match minute m (a float, 0–90). Passes every 1.2 minutes; before a goal, a run at that goal. */
function ballAt(m: number, goals: VResult["goals"], seed: number): { x: number; y: number } {
  const goal = goals.find((g) => m >= g.minute - 3 && m < g.minute + 0.6);
  if (goal) {
    const toRight = goal.side === "home";
    if (m >= goal.minute) return { x: toRight ? 101 : -1, y: 30 + hash(seed, goal.minute) * 4 };
    // Build-up: midfield → edge of the box → shot.
    const t = (m - (goal.minute - 3)) / 3;
    const startX = toRight ? 45 : 55, boxX = toRight ? 82 : 18, y0 = 10 + hash(seed, goal.minute * 7) * 44;
    if (t < 0.75) return { x: lerp(startX, boxX, ease(t / 0.75)), y: lerp(y0, 32 + (y0 - 32) * 0.3, ease(t / 0.75)) };
    return { x: lerp(boxX, toRight ? 101 : -1, ease((t - 0.75) / 0.25)), y: lerp(32 + (y0 - 32) * 0.3, 31, (t - 0.75) / 0.25) };
  }
  // Just after a goal: back to the centre spot.
  if (goals.some((g) => m >= g.minute + 0.6 && m < g.minute + 1.4) || m < 0.3) return { x: 50, y: 32 };
  const step = 1.2;
  const k = Math.floor(m / step);
  const spot = (i: number) => ({ x: 15 + hash(seed, i) * 70, y: 6 + hash(seed + 1, i) * 52 });
  const a = spot(k), b = spot(k + 1);
  const t = ease((m - k * step) / step);
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

export function MatchPitch({ home, away, result, kickoff, serverNow }: { home: string; away: string; result: VResult; kickoff: number; serverNow: number }) {
  const [offset] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);
  // A replay plays the match again from the start, on this device only.
  const [replayFrom, setReplayFrom] = useState<number | null>(null);

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setNow(Date.now() + offset);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [offset]);

  const start = replayFrom ?? kickoff;
  const m = Math.min(90, Math.max(0, ((now - start) / PLAY_MS) * 90));
  const over = m >= 90;
  const seed = result.home * 31 + result.away * 7 + home.length * 131 + away.length;
  const ball = over ? { x: 50, y: 32 } : ballAt(m, result.goals, seed);
  const shown = result.goals.filter((g) => g.minute <= m);
  const h = shown.filter((g) => g.side === "home").length, a = shown.filter((g) => g.side === "away").length;
  const justScored = result.goals.find((g) => m >= g.minute && m < g.minute + 4);

  // Each team keeps its shape and slides with the ball; the nearest player of each side chases it.
  const team = (side: "home" | "away") =>
    SHAPE.map(([bx, by], i) => {
      const x0 = side === "home" ? bx : W - bx, y0 = side === "home" ? by : H - by;
      const wob = Math.sin(m * 2.1 + i * 1.7 + (side === "home" ? 0 : 3)) * 1.2;
      return { x: x0 + (ball.x - 50) * (i === 0 ? 0.08 : 0.38) + wob, y: y0 + (ball.y - 32) * (i === 0 ? 0.25 : 0.18) + Math.cos(m * 1.7 + i) * 1.2 };
    }).map((p, i, all) => {
      if (i === 0 || over) return p;
      const nearest = all.reduce((best, q, j) => (j > 0 && Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(all[best]!.x - ball.x, all[best]!.y - ball.y) ? j : best), 1);
      return i === nearest ? { x: lerp(p.x, ball.x - (side === "home" ? 1.6 : -1.6), 0.85), y: lerp(p.y, ball.y, 0.85) } : p;
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 text-sm font-bold">
        <span className="flex min-w-0 flex-1 items-center gap-2 truncate">
          <span className="size-3 shrink-0 rounded-full bg-orange" aria-hidden />
          {home}
        </span>
        <span className="rounded-md bg-black px-3 py-1 font-extrabold tabular-nums text-white" aria-live="polite">
          {h} – {a}
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2 truncate">
          {away}
          <span className="size-3 shrink-0 rounded-full bg-blue" aria-hidden />
        </span>
      </div>
      <div className="relative overflow-hidden rounded-xl">
        <svg viewBox={`-3 -2 ${W + 6} ${H + 4}`} className="block h-auto w-full bg-[#1f7a3a]" role="img" aria-label={`${home} ${h}, ${away} ${a}, minute ${Math.floor(m)}`}>
          {Array.from({ length: 10 }, (_, i) => (
            <rect key={i} x={i * 10} y={0} width={5} height={H} fill="#ffffff" opacity={0.04} />
          ))}
          <g fill="none" stroke="#ffffff" strokeOpacity={0.75} strokeWidth={0.4}>
            <rect x={0} y={0} width={W} height={H} />
            <line x1={50} y1={0} x2={50} y2={H} />
            <circle cx={50} cy={32} r={8} />
            <rect x={0} y={16} width={14} height={32} />
            <rect x={W - 14} y={16} width={14} height={32} />
            <rect x={0} y={25} width={5} height={14} />
            <rect x={W - 5} y={25} width={5} height={14} />
            <rect x={-2} y={28} width={2} height={8} strokeWidth={0.6} />
            <rect x={W} y={28} width={2} height={8} strokeWidth={0.6} />
          </g>
          {team("home").map((p, i) => (
            <circle key={`h${i}`} cx={p.x} cy={p.y} r={1.7} fill={i === 0 ? "#facc15" : "#f97316"} stroke="#000" strokeWidth={0.3} />
          ))}
          {team("away").map((p, i) => (
            <circle key={`a${i}`} cx={p.x} cy={p.y} r={1.7} fill={i === 0 ? "#a3e635" : "#2563eb"} stroke="#000" strokeWidth={0.3} />
          ))}
          <circle cx={ball.x} cy={ball.y} r={1} fill="#fff" stroke="#000" strokeWidth={0.25} />
        </svg>
        {justScored && !over && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="animate-pulse rounded-xl bg-black/70 px-5 py-2 text-2xl font-extrabold text-orange">GOAL! {justScored.side === "home" ? home : away}</span>
          </div>
        )}
        <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs font-bold text-white tabular-nums">{over ? "Full time" : m < 0.05 ? "Kick-off" : `${Math.floor(m)}'`}</span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>{shown.length ? shown.map((g) => `${g.minute}' ${g.side === "home" ? home : away}`).join(" · ") : "No goals yet"}</span>
        {over && (
          <button type="button" onClick={() => setReplayFrom(Date.now() + offset)} className="font-semibold text-orange">
            Watch replay
          </button>
        )}
      </div>
    </div>
  );
}
