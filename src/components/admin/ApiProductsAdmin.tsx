"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { savePartnersAction, setOnSaleAction } from "@/app/actions/developer";
import type { ApiProduct, ProductKey } from "@/lib/api";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;

/** Which API products are on sale, and the payments / identity partner links shown on /developers. */
export function ApiProductsAdmin({ products, onSale, partners, canManage }: { products: ApiProduct[]; onSale: ProductKey[]; partners: string; canManage: boolean }) {
  const router = useRouter();
  const [sel, setSel] = useState<ProductKey[]>(onSale);
  const [text, setText] = useState(partners);
  const [msg, setMsg] = useState<{ error?: string; success?: string } | null>(null);
  const [pending, run] = useTransition();
  const go = (f: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    run(async () => {
      const r = await f();
      setMsg(r.ok ? { success: r.message } : { error: r.error });
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-4">
      {msg?.error && <p className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {products.map((p) => (
          <li key={p.key}>
            <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={sel.includes(p.key)}
                onChange={(e) => setSel((x) => (e.target.checked ? [...x, p.key] : x.filter((k) => k !== p.key)))}
                className="mt-1 size-4 accent-orange"
              />
              <span className="flex flex-col gap-0.5">
                <strong>
                  {p.name} <span className="font-normal text-muted">· {p.plans.map((x) => `${x.name} ${naira(x.price)}`).join(" · ")} / 30 days</span>
                </strong>
                <span className="text-xs text-muted">{p.tagline}</span>
                <span className="text-xs text-orange">Before ticking: {p.needs}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      {canManage && (
        <button type="button" disabled={pending} onClick={() => go(() => setOnSaleAction(sel))} className="h-10 w-fit rounded-lg bg-orange px-5 text-sm font-bold text-white disabled:opacity-60">
          Save what is on sale
        </button>
      )}
      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <strong className="text-sm">Payments and identity partners (shown on /developers)</strong>
        <p className="m-0 text-xs text-muted">
          These are sold by the licensed providers, not by you: put your partner / referral links here so businesses that sign up through you earn you commission. One per line:
          Category | Name | https:// link | short description.
        </p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} disabled={!canManage} className="rounded-lg border border-line bg-field p-3 font-mono text-xs text-ink focus:border-orange focus:outline-none" />
        {canManage && (
          <button type="button" disabled={pending} onClick={() => go(() => savePartnersAction(text))} className="h-10 w-fit rounded-lg border border-orange px-5 text-sm font-bold text-orange disabled:opacity-60">
            Save partner links
          </button>
        )}
      </div>
    </div>
  );
}
