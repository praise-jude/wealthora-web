"use client";

import { useEffect, useState } from "react";

type Ev = { minute: number; side: "home" | "away"; type: string; detail: string; player: string };

/**
 * An animated tracker for a real live match: the pitch, both teams, the ball pushed towards whoever has more of it (from the
 * live possession figure), and a banner for every goal or card as it arrives. Driven by the live data feed (refreshed about
 * once a minute), not by video. Nothing here decides anything: it only shows the feed.
 */
export function LiveTracker({ home, away, score, elapsed, status, events, possession }: {
  home: string; away: string; score: string | null; elapsed: number | null; status: string; events: Ev[]; possession: number | null;
}) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      setT(performance.now() / 1000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // The newest event, shown as a banner while it's fresh (the page refreshes every 30 seconds).
  const last = events.length ? events[events.length - 1] : null;
  const fresh = last && elapsed != null && elapsed - last.minute <= 2 ? last : null;
  // Home possession share (0–1): the ball spends that much of its time in the away half.
  const share = possession != null ? possession / 100 : 0.5;
  const phase = (Math.sin(t / 3.1) + 1) / 2;
  const attackHome = phase < share;
  const goalPush = fresh?.type === "Goal" ? (fresh.side === "home" ? 1 : -1) : 0;
  const ballX = goalPush ? (goalPush > 0 ? 96 : 4) : 50 + (attackHome ? 1 : -1) * (15 + Math.abs(Math.sin(t / 1.7)) * 25);
  const ballY = 32 + Math.sin(t / 1.3) * 18;
  const shape = (side: 0 | 1) =>
    [[5, 32], [20, 10], [18, 25], [18, 39], [20, 54], [38, 12], [36, 26], [36, 38], [38, 52], [50, 24], [50, 40]].map(([x, y], i) => {
      const bx = side ? 100 - x! : x!, by = side ? 64 - y! : y!;
      return { x: bx + (ballX - 50) * (i ? 0.35 : 0.06) + Math.sin(t * 1.4 + i + side * 2) * 1.2, y: by + (ballY - 32) * (i ? 0.2 : 0.2) + Math.cos(t * 1.1 + i) * 1.1 };
    });

  return (
    <div className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-xl">
        <svg viewBox="-3 -2 106 68" className="block h-auto w-full bg-[#1f7a3a]" role="img" aria-label={`${home} ${score ?? ""} ${away}, ${status === "HT" ? "half time" : `minute ${elapsed ?? ""}`}`}>
          <g fill="none" stroke="#fff" strokeOpacity={0.75} strokeWidth={0.4}>
            <rect x={0} y={0} width={100} height={64} />
            <line x1={50} y1={0} x2={50} y2={64} />
            <circle cx={50} cy={32} r={8} />
            <rect x={0} y={16} width={14} height={32} />
            <rect x={86} y={16} width={14} height={32} />
          </g>
          {shape(0).map((p, i) => (
            <circle key={`h${i}`} cx={p.x.toFixed(2)} cy={p.y.toFixed(2)} r={1.7} fill={i ? "#f97316" : "#facc15"} stroke="#000" strokeWidth={0.3} />
          ))}
          {shape(1).map((p, i) => (
            <circle key={`a${i}`} cx={p.x.toFixed(2)} cy={p.y.toFixed(2)} r={1.7} fill={i ? "#2563eb" : "#a3e635"} stroke="#000" strokeWidth={0.3} />
          ))}
          {status !== "HT" && <circle cx={ballX.toFixed(2)} cy={ballY.toFixed(2)} r={1} fill="#fff" stroke="#000" strokeWidth={0.25} />}
        </svg>
        <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs font-bold text-white">{status === "HT" ? "Half time" : `${elapsed ?? 0}'`}</span>
        {possession != null && (
          <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs font-bold text-white">
            Possession {possession}% – {100 - possession}%
          </span>
        )}
        {fresh && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="animate-pulse rounded-xl bg-black/75 px-5 py-2 text-xl font-extrabold text-orange">
              {fresh.type === "Goal" ? "GOAL! " : fresh.type === "Card" ? (fresh.detail.includes("Red") ? "🟥 " : "🟨 ") : ""}
              {fresh.player || (fresh.side === "home" ? home : away)} {fresh.minute}&apos;
            </span>
          </div>
        )}
      </div>
      <p className="m-0 text-xs text-muted">Live tracker from the match data feed, updated about every 30 seconds. Not a video.</p>
    </div>
  );
}
