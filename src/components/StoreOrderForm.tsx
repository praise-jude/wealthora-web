"use client";

import { useMemo, useState, useTransition } from "react";
import { placeStoreOrderAction } from "@/app/actions/vtustore";
import { lookupNetwork } from "@/lib/networks";

type Bundle = { code: string; name: string; price: number };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const input = "h-12 w-full rounded-lg border border-gray-300 bg-white px-3 text-base text-black focus:border-black focus:outline-none";

/** The public store page's order form: phone (network found from the number), airtime amount or data bundle, then payment details. */
export function StoreOrderForm({ slug, markupPct, data, bank, whatsapp }: { slug: string; markupPct: number; data: Record<string, Bundle[]>; bank: { name: string; account: string; holder: string }; whatsapp: string }) {
  const [kind, setKind] = useState<"airtime" | "data">("airtime");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("500");
  const [variation, setVariation] = useState("");
  const [done, setDone] = useState<{ id: string; price: number; label: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const net = useMemo(() => lookupNetwork(phone).network, [phone]);
  const bundles = net ? data[net] ?? [] : [];
  const price = kind === "airtime" ? Math.ceil((Math.round(Number(amount) * 100 || 0) * (100 + markupPct)) / 100) : bundles.find((b) => b.code === variation)?.price ?? 0;
  if (done) {
    const msg = `Hello, I paid ${naira(done.price)} for order ${done.id.slice(0, 8).toUpperCase()} (${done.label} to ${phone}).`;
    return (
      <div className="flex flex-col gap-3 rounded-2xl border-2 border-black bg-white p-5 text-black">
        <strong className="text-lg">Order placed: {done.label}</strong>
        <p className="m-0">
          Pay <strong>{naira(done.price)}</strong> to:
        </p>
        <p className="m-0 rounded-lg bg-gray-100 p-3 font-mono text-sm">
          {bank.name}
          <br />
          {bank.account}
          <br />
          {bank.holder}
        </p>
        <p className="m-0 text-sm">
          Order reference: <strong>{done.id.slice(0, 8).toUpperCase()}</strong>. After paying, send your proof on WhatsApp: it&apos;s delivered as soon as the payment is confirmed.
        </p>
        <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noopener noreferrer" className="grid h-12 place-items-center rounded-xl bg-green-600 font-bold text-white no-underline">
          Send proof on WhatsApp
        </a>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5 text-black">
      <div className="grid grid-cols-2 gap-2">
        {(["airtime", "data"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`h-11 rounded-lg font-bold ${kind === k ? "bg-black text-white" : "bg-gray-100"}`}>
            {k === "airtime" ? "Airtime" : "Data"}
          </button>
        ))}
      </div>
      <label className="flex flex-col gap-1 text-sm font-semibold">
        Phone number
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="08031234567" className={input} />
        <span className="text-xs font-normal text-gray-500">{phone.length >= 4 ? (net ? `Network: ${net}` : "Network not recognised") : " "}</span>
      </label>
      {kind === "airtime" ? (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Amount (₦)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" className={input} />
        </label>
      ) : (
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Bundle
          <select value={variation} onChange={(e) => setVariation(e.target.value)} className={input} disabled={!bundles.length}>
            <option value="">{net ? "Choose a bundle" : "Enter the phone number first"}</option>
            {bundles.map((b) => (
              <option key={b.code} value={b.code}>
                {b.name} · {naira(b.price)}
              </option>
            ))}
          </select>
        </label>
      )}
      {err && <p role="alert" className="m-0 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      <button
        type="button"
        disabled={pending || !net || !price}
        onClick={() =>
          run(async () => {
            const r = await placeStoreOrderAction(slug, { kind, phone, amount, variation });
            if (r.ok) setDone(r);
            else setErr(r.error);
          })
        }
        className="h-12 rounded-xl bg-black font-bold text-white disabled:opacity-40"
      >
        {price ? `Order for ${naira(price)}` : "Order"}
      </button>
    </div>
  );
}
