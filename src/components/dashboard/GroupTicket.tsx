"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { groupOwnerAction, joinGroupAction, type SimpleState } from "@/app/actions/together";
import { formatOdds } from "@/lib/betting";
import type { GroupView } from "@/server/groups";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, string> = { open: "Collecting shares", placed: "Placed · waiting for results", won: "WON", lost: "Lost", refunded: "Refunded", cancelled: "Cancelled" };

/** A group ticket: the picks, the pool, who is in, and joining or (for the organiser) placing it now or cancelling. */
export function GroupTicket({ g, link, minStake }: { g: GroupView; link: string; minStake: number }) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(Math.max(100, Math.min(1000, (g.target - g.pool) / 100))));
  const [res, setRes] = useState<SimpleState>(undefined);
  const [pending, run] = useTransition();
  const pct = Math.min(100, Math.round((g.pool / g.target) * 100));
  const left = g.target - g.pool;
  const open = g.status === "open";
  const act = (fn: () => Promise<SimpleState>) =>
    run(async () => {
      const r = await fn();
      setRes(r);
      router.refresh();
    });
  const share = `Join my group ticket "${g.title}" on Wealthora Bet: ${g.legs.length} picks at odds ${formatOdds(g.odds)}. Chip in and we share the winnings! ${link}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-[11px] font-extrabold tracking-[.14em] text-orange">GROUP TICKET · {g.code}</span>
            <h1 className="m-0 text-xl font-extrabold">{g.title}</h1>
            <span className="text-xs text-muted">
              Started by {g.owner}
              {open ? ` · joining closes ${when(g.deadline)}` : ""}
            </span>
          </div>
          <span className="rounded-full bg-field px-3 py-1 text-xs font-bold">
            {STATUS[g.status] ?? g.status}
            {g.betRef ? ` · ${g.betRef}` : ""}
          </span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {g.legs.map((l, i) => (
            <li key={i} className="flex items-center justify-between gap-3 rounded-lg bg-field px-3 py-2 text-sm">
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{l.label}</span>
                <span className="truncate text-xs text-muted">
                  {l.match} · {when(l.startsAt)}
                </span>
              </span>
              <strong className="tabular-nums">{formatOdds(l.odds)}</strong>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <span>
            Total odds <strong>{formatOdds(g.odds)}</strong>
            {g.boostBps ? ` · +${g.boostBps / 100}% boost` : ""}
          </span>
          <span>
            {g.status === "open" ? "Pays at the full target" : "Pays"} <strong>{naira(g.potential)}</strong>
          </span>
        </div>
      </section>

      <aside className="flex flex-col gap-3 self-start rounded-2xl border border-line bg-card p-5">
        <div className="flex flex-col gap-1.5">
          <span className="flex justify-between text-sm">
            <span>Pool</span>
            <strong>
              {naira(g.pool)} of {naira(g.target)}
            </strong>
          </span>
          <span className="h-2.5 overflow-hidden rounded-full bg-field">
            <span className="block h-full rounded-full bg-orange" style={{ width: `${pct}%` }} />
          </span>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
          {g.members.map((m, i) => (
            <li key={i} className="flex justify-between">
              <span>{m.name}</span>
              <span className="tabular-nums">
                {naira(m.amount)} · {Math.round((m.amount / Math.max(1, g.pool)) * 100)}%
              </span>
            </li>
          ))}
        </ul>
        {g.myShare > 0 && (
          <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-xs text-success">
            You&apos;re in with {naira(g.myShare)}. If it wins you get {Math.round((g.myShare / Math.max(1, g.pool)) * 100)}% of the winnings.
          </p>
        )}
        {open && g.myShare === 0 && left > 0 && (
          <div className="flex gap-2">
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-label="Your share (₦)" className="h-11 w-28 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none" />
            <button type="button" disabled={pending} onClick={() => act(() => joinGroupAction(g.code, amount))} className="h-11 flex-1 rounded-lg bg-orange text-sm font-bold text-white hover:bg-blue disabled:opacity-60">
              {pending ? "Joining…" : "Chip in"}
            </button>
          </div>
        )}
        {open && (
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-md bg-success px-3 text-xs font-bold text-white no-underline">
              Share on WhatsApp
            </a>
            <button type="button" onClick={() => navigator.clipboard?.writeText(link)} className="h-9 rounded-md border border-line px-3 text-xs font-semibold">
              Copy link
            </button>
          </div>
        )}
        {open && g.isOwner && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            <button type="button" disabled={pending || g.pool < minStake} onClick={() => act(() => groupOwnerAction(g.code, "place"))} className="h-9 rounded-md bg-blue px-3 text-xs font-bold text-white disabled:opacity-50">
              Place now with {naira(g.pool)}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (window.confirm("Cancel this group ticket? Everyone gets their share back.")) act(() => groupOwnerAction(g.code, "cancel"));
              }}
              className="h-9 rounded-md border border-line px-3 text-xs font-semibold text-danger"
            >
              Cancel and refund all
            </button>
          </div>
        )}
        {res?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{res.error}</p>}
        {res?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{res.success}</p>}
        <p className="m-0 text-xs leading-relaxed text-muted">
          The ticket is placed when the pool reaches the target, or 5 minutes before the first match with whatever was collected (refunded if below the minimum stake).
          Winnings are shared by what each person paid. 18+ only.
        </p>
      </aside>
    </div>
  );
}
