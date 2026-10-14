"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { placeOrderAction } from "@/app/actions/store";
import type { Order, Product } from "@/server/store";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Products, an order form (quantity, delivery address, phone), and the member's orders. */
export function StoreFront({ products, orders, phone }: { products: Product[]; orders: Order[]; phone: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [address, setAddress] = useState("");
  const [tel, setTel] = useState(phone);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  return (
    <div className="flex flex-col gap-5">
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
      {products.length === 0 ? (
        <p className="m-0 rounded-xl border border-line bg-card p-6 text-body">New merchandise is coming soon.</p>
      ) : (
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <li key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.image ? <img src={p.image} alt="" className="aspect-square w-full object-cover" loading="lazy" /> : <div className="grid aspect-square place-items-center bg-field text-5xl">👕</div>}
              <div className="flex flex-1 flex-col gap-2 p-4">
                <strong className="text-base">{p.name}</strong>
                {p.description && <span className="text-sm text-muted">{p.description}</span>}
                <span className="text-xl font-extrabold">{naira(p.price)}</span>
                <span className="text-xs text-muted">{p.stock ? `${p.stock} in stock` : "Sold out"}</span>
                {open === p.id ? (
                  <div className="flex flex-col gap-2">
                    <select value={qty} onChange={(e) => setQty(Number(e.target.value))} className={input} aria-label="Quantity">
                      {Array.from({ length: Math.min(10, p.stock) }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n} · {naira(p.price * n)}
                        </option>
                      ))}
                    </select>
                    <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder="Delivery address (street, area, city, state)" className={input} />
                    <input value={tel} onChange={(e) => setTel(e.target.value)} maxLength={20} inputMode="tel" placeholder="Phone for the delivery" className={input} />
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run(async () => {
                          const r = await placeOrderAction(p.id, qty, address, tel);
                          setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
                          if (r.ok) setOpen(null);
                          router.refresh();
                        })
                      }
                      className="h-10 rounded-lg bg-orange text-sm font-bold text-white disabled:opacity-60"
                    >
                      Pay {naira(p.price * qty)} from my wallet
                    </button>
                  </div>
                ) : (
                  <button type="button" disabled={!p.stock} onClick={() => { setOpen(p.id); setQty(1); }} className="mt-auto h-10 rounded-lg bg-orange text-sm font-bold text-white disabled:opacity-50">
                    {p.stock ? "Order" : "Sold out"}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <section className="flex flex-col gap-2 rounded-xl border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">My orders</h2>
        {orders.length === 0 ? (
          <p className="m-0 text-sm text-muted">No orders yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span>
                  {o.qty} × {o.name} · {naira(o.total)}
                  {o.note && <span className="text-xs text-muted"> · {o.note}</span>}
                </span>
                <strong className={o.status === "delivered" ? "text-success" : o.status === "cancelled" ? "text-danger" : "text-orange"}>{o.status}</strong>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
