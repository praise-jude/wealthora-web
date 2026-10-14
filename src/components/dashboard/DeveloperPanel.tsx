"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buyProductPlanAction, createKeyAction, requestBillsAction, requestMessagingAction, revokeKeyAction } from "@/app/actions/developer";
import type { ApiProduct, ProductKey } from "@/lib/api";
import type { ApiAccount, ApiKeyView } from "@/server/apiplatform";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
type Msg = { error?: string; success?: string } | null;
const input = "h-10 min-w-0 flex-1 rounded-lg border border-line bg-field px-3 text-sm text-ink focus:border-orange focus:outline-none";

export function DeveloperPanel({ keys, account, products, onSale, smsPrice }: { keys: ApiKeyView[]; account: ApiAccount; products: ApiProduct[]; onSale: ProductKey[]; smsPrice: number }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [company, setCompany] = useState(account.company ?? "");
  const [use, setUse] = useState("");
  const [newKey, setNewKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, run] = useTransition();
  const act = (f: () => Promise<{ ok: boolean; message?: string; error?: string; key?: string }>) =>
    run(async () => {
      const r = await f();
      setMsg(r.ok ? { success: r.message } : { error: r.error });
      if (r.key) setNewKey(r.key);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4">
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && <p role="status" className="m-0 rounded-md bg-success-tint px-3 py-2 text-sm text-success">{msg.success}</p>}

      <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">API keys</h2>
        {newKey && (
          <div className="flex flex-col gap-2 rounded-lg border border-orange bg-orange-tint p-3">
            <strong className="text-sm">Your new key (copy it now, it won&apos;t be shown again):</strong>
            <code className="break-all rounded bg-field px-2 py-1.5 text-xs">{newKey}</code>
            <button type="button" onClick={() => navigator.clipboard?.writeText(newKey).then(() => setMsg({ success: "Copied." }))} className="h-9 w-fit rounded-md bg-orange px-3 text-xs font-bold text-white">
              Copy key
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Key name, e.g. My Telegram bot" className={input} />
          <button type="button" disabled={pending} onClick={() => act(() => createKeyAction(name))} className="h-10 rounded-lg bg-orange px-4 text-sm font-bold text-white disabled:opacity-60">
            Create live key
          </button>
          <button type="button" disabled={pending} onClick={() => act(() => createKeyAction(name || "Sandbox", true))} className="h-10 rounded-lg border border-orange px-4 text-sm font-bold text-orange disabled:opacity-60">
            Create free sandbox key
          </button>
        </div>
        {keys.length === 0 ? (
          <p className="m-0 text-sm text-muted">No keys yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-field px-3 py-2 text-sm">
                <span className="flex min-w-0 flex-col">
                  <strong>{k.name}</strong>
                  <span className="text-xs text-muted">
                    <code>{k.prefix}…</code> · {k.today} calls today · {k.lastUsedAt ? `last used ${when(k.lastUsedAt)}` : "never used"}
                  </span>
                </span>
                {k.status === "active" ? (
                  <button type="button" disabled={pending} onClick={() => confirm("Revoke this key? Apps using it stop working at once.") && act(() => revokeKeyAction(k.id))} className="h-8 rounded-md border border-danger px-3 text-xs font-bold text-danger">
                    Revoke
                  </button>
                ) : (
                  <span className="text-xs font-bold uppercase text-muted">Revoked</span>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 text-xs text-muted">Send your key in the <code>X-API-Key</code> header. Keep it secret: anyone with it can use your plan (and, with bills access, your wallet). Without a paid plan a key gets {account.perDay} calls a day.
          {" "}<strong>Sandbox keys</strong> (<code>wb_test_…</code>) are free: every product answers, 50 calls a day each (AI Chat 10), and bills payments and SMS are simulated, so nothing is charged or sent.</p>
      </section>

      {products.map((prod) => {
        const sub = account.subs[prod.key];
        const live = onSale.includes(prod.key);
        return (
          <section key={prod.key} className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-lg font-extrabold">{prod.name} API</h2>
              {sub?.active ? (
                <span className="rounded-full bg-success-tint px-3 py-1 text-xs font-bold text-success">
                  {prod.plans.find((p) => p.key === sub.plan)?.name} · until {when(sub.paidUntil)}
                </span>
              ) : (
                !live && <span className="rounded-full bg-field px-3 py-1 text-xs font-bold text-muted">Coming soon</span>
              )}
            </div>
            <p className="m-0 text-sm text-body">{prod.tagline}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {prod.plans.map((p) => (
                <div key={p.key} className="flex flex-col gap-2 rounded-lg border border-line p-4">
                  <strong className="text-base">{p.name}</strong>
                  <span className="text-2xl font-extrabold">
                    {naira(p.price)} <span className="text-sm font-semibold text-muted">/ 30 days</span>
                  </span>
                  <span className="text-sm text-muted">{p.blurb}</span>
                  <button
                    type="button"
                    disabled={pending || !live}
                    onClick={() => confirm(`Pay ${naira(p.price)} from your wallet for ${prod.name} ${p.name} (30 days)?`) && act(() => buyProductPlanAction(p.key))}
                    className="mt-auto h-10 rounded-lg bg-orange text-sm font-bold text-white disabled:opacity-50"
                  >
                    {!live ? "Coming soon" : sub?.active && sub.plan === p.key ? "Extend 30 days" : `Buy ${p.name}`}
                  </button>
                </div>
              ))}
            </div>
          </section>
        );
      })}

      <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">Bills API (for businesses)</h2>
        {account.bills ? (
          <p className="m-0 text-sm text-body">
            <strong className="text-success">Approved.</strong> Buy airtime, data, TV, electricity and WAEC/JAMB PINs from your wallet through the API: up to {naira(account.billsMax)} a payment and{" "}
            {naira(account.billsDaily)} a day.
          </p>
        ) : (
          <>
            <p className="m-0 text-sm text-body">Run a VTU site, POS or app? Sell airtime and bills to your customers through our API, paid from your Wealthora wallet. Every business is checked first.</p>
            <div className="flex flex-wrap gap-2">
              <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="Your business name" className={input} />
              <button type="button" disabled={pending} onClick={() => act(() => requestBillsAction(company))} className="h-10 rounded-lg border border-orange px-4 text-sm font-bold text-orange disabled:opacity-60">
                {account.company ? "Update request" : "Request access"}
              </button>
            </div>
            {account.company && <span className="text-xs text-muted">Requested for &ldquo;{account.company}&rdquo;. We&apos;ll notify you when it&apos;s approved.</span>}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
        <h2 className="m-0 text-lg font-extrabold">Messaging API (SMS, for businesses)</h2>
        {account.messaging ? (
          <p className="m-0 text-sm text-body">
            <strong className="text-success">Approved.</strong> Send SMS through the API at ₦{smsPrice} per 160-character page, paid from your wallet: up to {account.smsDaily.toLocaleString("en-US")} pages a day. A message that
            can&apos;t be sent is refunded at once.
          </p>
        ) : (
          <>
            <p className="m-0 text-sm text-body">
              Send order updates, codes and receipts to your customers by SMS from your own app, at ₦{smsPrice} a page, paid from your wallet. For transactional messages only; every business is checked first.
            </p>
            <div className="flex flex-col gap-2">
              <input value={company} onChange={(e) => setCompany(e.target.value)} maxLength={80} placeholder="Your business name" className={input} />
              <input value={use} onChange={(e) => setUse(e.target.value)} maxLength={200} placeholder="What will you send? e.g. order confirmations, login codes" className={input} />
              <button type="button" disabled={pending} onClick={() => act(() => requestMessagingAction(company, use))} className="h-10 w-fit rounded-lg border border-orange px-4 text-sm font-bold text-orange disabled:opacity-60">
                Request messaging access
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
