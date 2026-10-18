"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const pad = (n: number) => String(n).padStart(2, "0");

/** Time left to kick-off as boxed digits (days appear when it's more than a day away). At zero the page reloads to go live. */
export function Countdown({ to }: { to: string }) {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const target = Date.parse(to);
    const tick = () => {
      const ms = target - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0) router.refresh();
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [to, router]);
  if (left === null) return <div className="h-[72px]" aria-hidden />;
  if (left === 0) return <div className="text-xl font-extrabold text-danger">Kick-off!</div>;
  const s = Math.floor(left / 1000);
  const parts: [string, string][] = [
    ...(s >= 86_400 ? ([[String(Math.floor(s / 86_400)), "days"]] as [string, string][]) : []),
    [pad(Math.floor((s % 86_400) / 3600)), "hours"],
    [pad(Math.floor((s % 3600) / 60)), "minutes"],
    [pad(s % 60), "seconds"],
  ];
  return (
    <div className="flex items-start gap-1.5" role="timer" aria-label={`Kick-off in ${parts.map(([v, u]) => `${Number(v)} ${u}`).join(", ")}`}>
      {parts.map(([v, u], i) => (
        <div key={u} className="flex items-start gap-1.5">
          {i > 0 && <span className="pt-2 text-xl font-extrabold text-white/70">:</span>}
          <div className="flex flex-col items-center gap-1">
            <div className="flex gap-1">
              {v.split("").map((d, j) => (
                <span key={j} className="grid h-11 w-8 place-items-center rounded-md bg-white/15 text-2xl font-extrabold tabular-nums text-white">{d}</span>
              ))}
            </div>
            <span className="text-[11px] text-white/80">{u}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
