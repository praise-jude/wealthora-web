"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaCrown } from "react-icons/fa6";
import { enterFantasyAction } from "@/app/actions/fantasy";
import { cn } from "@/components/ui/cn";

type Fx = { id: string; home: string; away: string; league: string; startsAt: string };
type Pick = { fixture: string; side: "home" | "away" };
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" });

/** Pick 5 teams from today's matches (one per match) and a captain. */
export function FantasyPicker({ fixtures, initial, fee, entered }: { fixtures: Fx[]; initial: { picks: Pick[]; captain: number } | null; fee: string; entered: boolean }) {
  const router = useRouter();
  const [picks, setPicks] = useState<Pick[]>(initial?.picks ?? []);
  const [captain, setCaptain] = useState(initial?.captain ?? 0);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const name = (p: Pick) => {
    const f = fixtures.find((x) => x.id === p.fixture);
    return f ? (p.side === "home" ? f.home : f.away) : "Team";
  };

  function toggle(fixture: string, side: "home" | "away") {
    setMsg(null);
    setPicks((ps) => {
      const at = ps.findIndex((p) => p.fixture === fixture);
      if (at >= 0 && ps[at]!.side === side) {
        if (captain >= ps.length - 1) setCaptain(0);
        return ps.filter((_, i) => i !== at);
      }
      if (at >= 0) return ps.map((p, i) => (i === at ? { fixture, side } : p));
      if (ps.length >= 5) {
        setMsg({ error: "You have 5 teams. Tap one of them to drop it first." });
        return ps;
      }
      return [...ps, { fixture, side }];
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-2">
        {fixtures.length === 0 && <p className="m-0 rounded-lg border border-line bg-card p-5 text-sm text-muted">No more matches today. Come back tomorrow for a new contest.</p>}
        {fixtures.map((f) => {
          const mine = picks.find((p) => p.fixture === f.id);
          return (
            <div key={f.id} className="flex flex-col gap-2 rounded-lg border border-line bg-card p-3">
              <span className="text-xs text-muted">
                {f.league} · {time(f.startsAt)}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(["home", "away"] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => toggle(f.id, side)}
                    className={cn("min-h-11 rounded-md px-3 py-2 text-sm font-bold", mine?.side === side ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}
                  >
                    {side === "home" ? f.home : f.away}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <aside className="flex flex-col gap-3 self-start rounded-lg border border-line bg-card p-5 lg:sticky lg:top-4" aria-label="Your Fantasy 5 team">
        <span className="text-base font-bold">Your team ({picks.length}/5)</span>
        {picks.length === 0 && <span className="text-sm text-muted">Tap a team in a match to add it. One team per match.</span>}
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {picks.map((p, i) => (
            <li key={p.fixture} className="flex items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm font-semibold">
              {name(p)}
              <button
                type="button"
                onClick={() => setCaptain(i)}
                aria-pressed={captain === i}
                className={cn("flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-extrabold", captain === i ? "bg-orange text-white" : "border border-line text-muted")}
              >
                <FaCrown aria-hidden /> {captain === i ? "Captain ×2" : "Make captain"}
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          disabled={pending || picks.length !== 5}
          onClick={() =>
            run(async () => {
              const r = await enterFantasyAction(picks, captain);
              setMsg(r.ok ? { success: r.message } : { error: r.error });
              router.refresh();
            })
          }
          className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60"
        >
          {pending ? "Saving…" : entered ? "Save changes (free)" : `Enter for ${fee}`}
        </button>
        {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
        {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
        <p className="m-0 text-xs text-muted">Win 3 · draw 1 · each goal 1 · clean sheet 2. Your captain scores double. Change your team free until your first match kicks off.</p>
      </aside>
    </div>
  );
}
