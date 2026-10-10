"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { battlePickAction } from "@/app/actions/battle";
import { formatOdds } from "@/lib/betting";
import type { BattleMatch } from "@/server/battle";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Today's matches with their prices: tap one outcome to post it as a free pick. */
export function BattlePicker({ matches, left, picked }: { matches: BattleMatch[]; left: number; picked: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const shown = matches.filter((m) => !q || `${m.home} ${m.away} ${m.league}`.toLowerCase().includes(q.toLowerCase())).slice(0, 40);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">{left > 0 ? `${left} pick${left === 1 ? "" : "s"} left today` : "All picks made today. Come back tomorrow!"}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a team" aria-label="Search a team" className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none sm:max-w-xs" />
      </div>
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      {shown.length === 0 && <p className="m-0 text-sm text-muted">No matches open for picks right now.</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {shown.map((m) => {
          const done = picked.includes(m.id);
          return (
            <li key={m.id} className="flex flex-col gap-2 rounded-lg border border-line bg-card p-3">
              <span className="flex flex-wrap justify-between gap-2 text-sm">
                <strong>
                  {m.home} v {m.away}
                </strong>
                <span className="text-xs text-muted">
                  {m.league} · {when(m.startsAt)}
                </span>
              </span>
              {done ? (
                <span className="text-xs font-bold text-success">Your pick is in for this match.</span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {m.prices.map((p) => (
                    <button
                      key={`${p.market}:${p.outcome}`}
                      type="button"
                      disabled={pending || left <= 0}
                      onClick={() =>
                        run(async () => {
                          const r = await battlePickAction(m.id, p.market, p.outcome, p.odds);
                          setMsg(r.ok ? { success: r.message } : { error: r.error });
                          router.refresh();
                        })
                      }
                      className="flex items-center gap-2 rounded-md bg-field px-3 py-1.5 text-xs font-semibold hover:bg-orange-tint disabled:opacity-50"
                    >
                      {p.label} <strong className="text-orange">{formatOdds(p.odds)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
