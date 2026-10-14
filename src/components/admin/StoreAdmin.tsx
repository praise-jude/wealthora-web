"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveProductAction, setOrderStatusAction } from "@/app/actions/store";
import type { Order, Product } from "@/server/store";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";
const blank = { id: "", name: "", description: "", price: "", stock: "", image: "", active: true };

/** Products (add, edit, hide) and orders (ship, deliver, cancel with refund). */
export function StoreAdmin({ products, orders }: { products: Product[]; orders: Order[] }) {
  const router = useRouter();
  const [f, setF] = useState(blank);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const go = (p: Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    run(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: r.message! } : { ok: false, text: r.error! });
      if (r.ok) after?.();
      router.refresh();
    });
  const set = (k: "name" | "description" | "price" | "stock" | "image") => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const open = orders.filter((o) => o.status === "pending" || o.status === "shipped");
  return (
    <div className="flex flex-col gap-5">
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}

      <section className="flex flex-col gap-2">
        <strong className="text-sm">Orders to fulfil ({open.length})</strong>
        {open.length === 0 ? (
          <p className="m-0 text-sm text-muted">Nothing waiting.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {open.map((o) => (
              <li key={o.id} className="flex flex-col gap-2 rounded-lg border border-line p-3 text-sm">
                <span className="flex flex-wrap justify-between gap-2">
                  <strong>
                    {o.qty} × {o.name} · {naira(o.total)}
                  </strong>
                  <span className="rounded-full bg-orange-tint px-2 py-0.5 text-xs font-bold text-orange">{o.status}</span>
                </span>
                <span className="text-xs text-muted">
                  {o.address} · {o.phone} · {new Date(o.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}
                </span>
                <span className="flex flex-wrap gap-2">
                  <input value={notes[o.id] ?? ""} onChange={(e) => setNotes((x) => ({ ...x, [o.id]: e.target.value }))} maxLength={200} placeholder="Note for the member, e.g. tracking number" className={`${input} max-w-xs`} />
                  {o.status === "pending" && (
                    <button type="button" disabled={pending} onClick={() => go(setOrderStatusAction(o.id, "shipped", notes[o.id] ?? ""))} className="h-10 rounded-md bg-orange px-3 text-xs font-bold text-white">
                      Mark shipped
                    </button>
                  )}
                  <button type="button" disabled={pending} onClick={() => go(setOrderStatusAction(o.id, "delivered", notes[o.id] ?? ""))} className="h-10 rounded-md bg-success px-3 text-xs font-bold text-white">
                    Mark delivered
                  </button>
                  <button type="button" disabled={pending} onClick={() => confirm("Cancel this order and refund the member?") && go(setOrderStatusAction(o.id, "cancelled", notes[o.id] ?? ""))} className="h-10 rounded-md border border-danger px-3 text-xs font-bold text-danger">
                    Cancel and refund
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-line p-4">
        <strong className="text-sm">{f.id ? "Edit product" : "Add a product"}</strong>
        <div className="grid gap-2 sm:grid-cols-3">
          <input value={f.name} onChange={set("name")} maxLength={100} placeholder="Name, e.g. Wealthora home jersey" className={`${input} sm:col-span-3`} />
          <input value={f.price} onChange={set("price")} inputMode="numeric" placeholder="Price ₦" className={input} />
          <input value={f.stock} onChange={set("stock")} inputMode="numeric" placeholder="In stock" className={input} />
          <input value={f.image} onChange={set("image")} maxLength={320} placeholder="Picture: /media/… link" className={input} />
        </div>
        <textarea value={f.description} onChange={set("description")} maxLength={1000} rows={2} placeholder="Sizes, colours, material…" className="rounded-lg border border-line bg-field p-3 text-sm text-ink" />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.active} onChange={(e) => setF((x) => ({ ...x, active: e.target.checked }))} className="size-4 accent-orange" /> On sale
        </label>
        <div className="flex gap-2">
          <button type="button" disabled={pending} onClick={() => go(saveProductAction(f), () => setF(blank))} className="h-10 rounded-lg bg-orange px-5 text-sm font-bold text-white">
            {f.id ? "Save product" : "Add product"}
          </button>
          {f.id && (
            <button type="button" onClick={() => setF(blank)} className="h-10 rounded-lg border border-line px-4 text-sm">
              Cancel edit
            </button>
          )}
        </div>
      </section>

      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
        {products.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-line p-3 text-sm">
            <span>
              <strong>{p.name}</strong> <span className="text-muted">· {naira(p.price)} · {p.stock} left{p.active ? "" : " · hidden"}</span>
            </span>
            <button type="button" onClick={() => setF({ id: p.id, name: p.name, description: p.description ?? "", price: String(p.price / 100), stock: String(p.stock), image: p.image ?? "", active: p.active })} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
              Edit
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
