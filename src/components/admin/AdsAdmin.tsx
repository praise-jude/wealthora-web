"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decideAdAction, takeDownAdAction } from "@/app/actions/ads";
import type { AdView } from "@/server/ads";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });

function AdCard({ a, mode }: { a: AdView; mode: "pending" | "live" | "past" }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const act = (f: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    run(async () => {
      const r = await f();
      setMsg(r.ok ? { success: r.message } : { error: r.error });
      router.refresh();
    });
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded banner */}
      <img src={a.image} alt="" className="max-h-40 w-full rounded object-cover" />
      <span className="flex flex-wrap items-center justify-between gap-2">
        <strong>{a.business}</strong>
        <span className="text-xs text-muted">
          {a.slotName} · {a.weeks} week{a.weeks === 1 ? "" : "s"} · {naira(a.price)} · booked {date(a.createdAt)}
        </span>
      </span>
      {a.headline && <span className="text-body">“{a.headline}”</span>}
      <a href={a.link} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-xs">
        {a.link}
      </a>
      {mode !== "pending" && (
        <span className="text-xs text-muted">
          {a.status === "rejected" ? "Turned down" : a.startsAt && a.endsAt ? `${date(a.startsAt)} to ${date(a.endsAt)}` : ""} · {a.clicks} clicks{a.note ? ` · ${a.note}` : ""}
        </span>
      )}
      {msg?.error && <span role="alert" className="text-xs text-danger">{msg.error}</span>}
      {msg?.success && <span role="status" className="text-xs text-success">{msg.success}</span>}
      {mode !== "past" && (
        <div className="flex flex-wrap gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder={mode === "pending" ? "Reason if turning it down (the business sees it)" : "Reason for taking it down (the business sees it)"}
            className="h-9 min-w-0 flex-1 rounded-md border border-line bg-field px-2 text-xs text-ink focus:border-orange focus:outline-none"
          />
          {mode === "pending" ? (
            <>
              <button type="button" disabled={pending} onClick={() => act(() => decideAdAction(a.id, true, note))} className="h-9 rounded-md bg-success px-3 text-xs font-bold text-white disabled:opacity-60">
                Approve
              </button>
              <button type="button" disabled={pending} onClick={() => act(() => decideAdAction(a.id, false, note))} className="h-9 rounded-md border border-danger px-3 text-xs font-bold text-danger disabled:opacity-60">
                Turn down and refund
              </button>
            </>
          ) : (
            <button type="button" disabled={pending} onClick={() => confirm("Take this advert down now? The unused days are refunded.") && act(() => takeDownAdAction(a.id, note))} className="h-9 rounded-md border border-danger px-3 text-xs font-bold text-danger disabled:opacity-60">
              Take down
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function AdsAdmin({ ads, mode }: { ads: AdView[]; mode: "pending" | "live" | "past" }) {
  if (!ads.length) return <p className="m-0 text-sm text-muted">{mode === "pending" ? "No adverts waiting." : mode === "live" ? "No adverts live." : "None yet."}</p>;
  return (
    <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
      {ads.map((a) => (
        <AdCard key={a.id} a={a} mode={mode} />
      ))}
    </ul>
  );
}
