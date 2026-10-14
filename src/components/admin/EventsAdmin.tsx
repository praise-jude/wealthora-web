"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkInAction, saveEventAction, setEventStatusAction } from "@/app/actions/eventtickets";
import type { EventView } from "@/server/eventtickets";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const blank = { id: "", title: "", venue: "", city: "", startsAt: "", description: "", image: "", types: "Regular 2000 150\nVIP 5000 30" };
/** "2026-10-20T19:00:00Z" → the Lagos local value a datetime-local input wants. */
const local = (iso: string) => new Date(Date.parse(iso) + 3_600_000).toISOString().slice(0, 16);

/** Create and edit events, stop or cancel sales, and check tickets in at the door. */
export function EventsAdmin({ events }: { events: EventView[] }) {
  const router = useRouter();
  const [f, setF] = useState(blank);
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const go = (p: Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    run(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: r.message! } : { ok: false, text: r.error! });
      if (r.ok) after?.();
      router.refresh();
    });
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <div className="flex flex-col gap-5">
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}

      <section className="flex flex-col gap-2 rounded-lg border border-orange p-4">
        <strong className="text-sm">Door check-in</strong>
        <div className="flex flex-wrap gap-2">
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="Ticket code, e.g. K7PX2QRM" className={`${input} max-w-xs font-mono tracking-widest`} />
          <button type="button" disabled={pending} onClick={() => go(checkInAction(code), () => setCode(""))} className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white">
            Check in
          </button>
        </div>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-line p-4">
        <strong className="text-sm">{f.id ? "Edit event" : "New event"}</strong>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={f.title} onChange={set("title")} maxLength={120} placeholder="Title, e.g. Arsenal v Chelsea big-screen night" className={input} />
          <input type="datetime-local" value={f.startsAt} onChange={set("startsAt")} className={input} aria-label="Starts (Lagos time)" />
          <input value={f.venue} onChange={set("venue")} maxLength={120} placeholder="Venue" className={input} />
          <input value={f.city} onChange={set("city")} maxLength={60} placeholder="City" className={input} />
        </div>
        <input value={f.image} onChange={set("image")} maxLength={320} placeholder="Picture: /media/… link from Admin → Content (optional)" className={input} />
        <textarea value={f.description} onChange={set("description")} maxLength={1500} rows={3} placeholder="What to expect, dress code, age limit…" className="rounded-lg border border-line bg-field p-3 text-sm text-ink" />
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Ticket types: one per line, name then price in naira then how many (price 0 = free)
          <textarea value={f.types} onChange={set("types")} rows={3} className="rounded-lg border border-line bg-field p-3 font-mono text-xs text-ink" />
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() => go(saveEventAction({ ...f, startsAt: f.startsAt ? new Date(`${f.startsAt}:00+01:00`).toISOString() : "" }), () => setF(blank))}
            className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white"
          >
            {f.id ? "Save changes" : "Create event"}
          </button>
          {f.id && (
            <button type="button" onClick={() => setF(blank)} className="h-10 rounded-lg border border-line px-4 text-sm">
              Cancel edit
            </button>
          )}
        </div>
      </section>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {events.map((e) => {
          const sold = e.types.reduce((t, x) => t + x.sold, 0);
          const revenue = e.types.reduce((t, x) => t + x.sold * x.price, 0);
          return (
            <li key={e.id} className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
              <span className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {e.title} <span className="font-normal text-muted">· {new Date(e.startsAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })} · {e.city}</span>
                </strong>
                <span className="rounded-full bg-field px-2 py-0.5 text-xs font-bold">{e.status}</span>
              </span>
              <span className="text-xs text-muted">
                {e.types.map((t) => `${t.name} ${t.sold}/${t.qty}`).join(" · ")} · {sold} sold · {naira(revenue)}
              </span>
              <span className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setF({ id: e.id, title: e.title, venue: e.venue, city: e.city, startsAt: local(e.startsAt), description: e.description ?? "", image: e.image ?? "", types: e.types.map((t) => `${t.name} ${t.price / 100} ${t.qty}`).join("\n") })} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
                  Edit
                </button>
                {e.status === "on_sale" && (
                  <button type="button" disabled={pending} onClick={() => go(setEventStatusAction(e.id, "closed"))} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
                    Stop sales
                  </button>
                )}
                {e.status === "closed" && (
                  <button type="button" disabled={pending} onClick={() => go(setEventStatusAction(e.id, "on_sale"))} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
                    Back on sale
                  </button>
                )}
                {e.status !== "cancelled" && (
                  <button type="button" disabled={pending} onClick={() => confirm(`Cancel "${e.title}" and refund every unused ticket?`) && go(setEventStatusAction(e.id, "cancelled"))} className="h-8 rounded-md border border-danger px-3 text-xs font-bold text-danger">
                    Cancel and refund
                  </button>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
