"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveStoreAction, settleStoreOrderAction } from "@/app/actions/vtustore";
import type { StoreOrder, StoreView } from "@/server/vtustore";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const input = "h-10 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

/** Reseller: set up the white-label store page, and deliver or cancel its customers' orders. */
export function VtuStoreAdmin({ store, orders, active, siteUrl }: { store: StoreView | null; orders: StoreOrder[]; active: boolean; siteUrl: string }) {
  const router = useRouter();
  const [f, setF] = useState({ slug: store?.slug ?? "", brand: store?.brand ?? "", whatsapp: store?.whatsapp ?? "", bankName: store?.bankName ?? "", bankAccount: store?.bankAccount ?? "", accountName: store?.accountName ?? "", markupPct: String(store?.markupPct ?? 3) });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, run] = useTransition();
  const go = (p: Promise<{ ok: boolean; message?: string; error?: string }>) =>
    run(async () => {
      const r = await p;
      setMsg(r.ok ? { ok: true, text: r.message! } : { ok: false, text: r.error! });
      router.refresh();
    });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const waiting = orders.filter((o) => o.status === "pending");
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
      <h2 className="m-0 text-lg font-extrabold">My VTU store</h2>
      {!active ? (
        <p className="m-0 text-sm text-muted">Get your own branded airtime and data shop: buy the VTU Store plan in Dashboard → Developer API (reseller approval needed).</p>
      ) : (
        <>
          {store && (
            <p className="m-0 text-sm">
              Your store: <a href={`/s/${store.slug}`} target="_blank" rel="noreferrer" className="font-bold">{`${siteUrl}/s/${store.slug}`}</a>. Share it on WhatsApp, Instagram and your status.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={f.slug} onChange={set("slug")} disabled={Boolean(store)} maxLength={30} placeholder="Store address, e.g. ada-vtu" className={input} />
            <input value={f.brand} onChange={set("brand")} maxLength={60} placeholder="Store name, e.g. Ada Data Plug" className={input} />
            <input value={f.whatsapp} onChange={set("whatsapp")} maxLength={15} inputMode="tel" placeholder="WhatsApp, e.g. 2348031234567" className={input} />
            <input value={f.markupPct} onChange={set("markupPct")} inputMode="numeric" placeholder="Your markup %" className={input} aria-label="Markup percent" />
            <input value={f.bankName} onChange={set("bankName")} maxLength={60} placeholder="Bank customers pay into" className={input} />
            <input value={f.bankAccount} onChange={set("bankAccount")} maxLength={10} inputMode="numeric" placeholder="10-digit account number" className={input} />
            <input value={f.accountName} onChange={set("accountName")} maxLength={80} placeholder="Account name" className={`${input} sm:col-span-2`} />
          </div>
          <button type="button" disabled={pending} onClick={() => go(saveStoreAction(f))} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white disabled:opacity-60">
            {store ? "Save store" : "Create my store"}
          </button>
        </>
      )}
      {msg && <p role="status" className={`m-0 rounded-md px-3 py-2 text-sm ${msg.ok ? "bg-success-tint text-success" : "bg-danger-tint text-danger"}`}>{msg.text}</p>}
      {orders.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <strong className="text-sm">Orders ({waiting.length} waiting)</strong>
          <p className="m-0 text-xs text-muted">Check the customer&apos;s payment reached your bank first, then press Deliver: it&apos;s bought from your wallet at your reseller price.</p>
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
            {orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2">
                <span className="min-w-0">
                  <strong>{o.id.slice(0, 8).toUpperCase()}</strong> · {o.label} → {o.target} · customer pays {naira(o.price)}
                </span>
                {o.status === "pending" ? (
                  <span className="flex gap-2">
                    <button type="button" disabled={pending} onClick={() => confirm(`Has ${naira(o.price)} reached your bank? Deliver ${o.label} to ${o.target}?`) && go(settleStoreOrderAction(o.id, "deliver"))} className="h-8 rounded-md bg-success px-3 text-xs font-bold text-white">
                      Paid → Deliver
                    </button>
                    <button type="button" disabled={pending} onClick={() => go(settleStoreOrderAction(o.id, "cancel"))} className="h-8 rounded-md border border-line px-3 text-xs font-bold">
                      Cancel
                    </button>
                  </span>
                ) : (
                  <span className={`text-xs font-bold ${o.status === "delivered" ? "text-success" : "text-muted"}`}>{o.status}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
