"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buyTicketsAction } from "@/app/actions/eventtickets";

type T = { key: string; name: string; price: number; qty: number; sold: number };
const naira = (k: number) => (k ? `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "Free");
const input = "h-11 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Pick a ticket type and how many, then pay from the wallet. Visitors are asked to sign in first. */
export function BuyTickets({ eventId, types, signedIn }: { eventId: string; types: T[]; signedIn: boolean }) {
  const router = useRouter();
  const open = types.filter((t) => t.sold < t.qty);
  const [key, setKey] = useState(open[0]?.key ?? "");
  const [qty, setQty] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const t = types.find((x) => x.key === key);
  if (!open.length) return <p className="m-0 rounded-lg bg-field px-4 py-3 text-sm font-bold">Sold out.</p>;
  if (!signedIn)
    return (
      <Link href="/sign-up" prefetch={false} className="inline-flex h-12 w-fit items-center rounded-xl bg-orange px-6 font-bold text-white no-underline">
        Create a free account to buy tickets
      </Link>
    );
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <select value={key} onChange={(e) => setKey(e.target.value)} className={`${input} min-w-0 flex-1`} aria-label="Ticket type">
          {open.map((x) => (
            <option key={x.key} value={x.key}>
              {x.name} · {naira(x.price)} · {x.qty - x.sold} left
            </option>
          ))}
        </select>
        <select value={qty} onChange={(e) => setQty(Number(e.target.value))} className={`${input} w-24`} aria-label="How many">
          {Array.from({ length: Math.min(10, t ? t.qty - t.sold : 1) }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        disabled={pending || !t}
        onClick={() =>
          run(async () => {
            const r = await buyTicketsAction(eventId, key, qty);
            setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
            router.refresh();
          })
        }
        className="h-12 rounded-xl bg-orange font-bold text-white disabled:opacity-60"
      >
        {t ? `Pay ${naira(t.price * qty)} from my wallet` : "Buy"}
      </button>
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
    </div>
  );
}
