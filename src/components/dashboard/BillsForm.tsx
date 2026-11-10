"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FaBolt, FaGraduationCap, FaMobileScreen, FaTv, FaWifi } from "react-icons/fa6";
import { billVariationsAction, payBillAction, verifyBillAction } from "@/app/actions/bills";
import { cn } from "@/components/ui/cn";

type Kind = "airtime" | "data" | "tv" | "power" | "education";
type Svc = { id: string; name: string };
type Variation = { code: string; name: string; amount: number; fixed: boolean };
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const input = "h-11 w-full rounded-lg border border-line bg-field px-3 text-sm text-ink placeholder:text-muted focus:border-orange focus:outline-none";
const label = "flex flex-col gap-1 text-xs font-semibold";
const TABS: { k: Kind; name: string; icon: React.ReactNode }[] = [
  { k: "airtime", name: "Airtime", icon: <FaMobileScreen /> },
  { k: "data", name: "Data", icon: <FaWifi /> },
  { k: "tv", name: "TV", icon: <FaTv /> },
  { k: "power", name: "Electricity", icon: <FaBolt /> },
  { k: "education", name: "WAEC/JAMB", icon: <FaGraduationCap /> },
];

/** Buy airtime and data, renew TV, or pay for electricity from the wallet. */
/** A profile phone saved as +234… or 234… shown the way the providers want it (080…). */
const localPhone = (p: string) => p.replace(/[\s()-]/g, "").replace(/^\+?234(?=[789][01]\d{8}$)/, "0");

export function BillsForm({ services, balance, phone: savedPhone }: { services: Record<Kind, Svc[]>; balance: number; phone: string }) {
  const phone = localPhone(savedPhone ?? "");
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("airtime");
  const [service, setService] = useState(services.airtime[0]!.id);
  const [target, setTarget] = useState(phone);
  // Electricity, TV and JAMB are paid to a meter / card / profile number, so the receipt (and the token, by SMS) needs a phone too.
  const [receiptPhone, setReceiptPhone] = useState(phone);
  const [amount, setAmount] = useState("500");
  const [vars, setVars] = useState<Variation[]>([]);
  const [variation, setVariation] = useState("");
  const [meterType, setMeterType] = useState("prepaid");
  const [customer, setCustomer] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ error?: string; success?: string; receipt?: string } | null>(null);
  const [pending, run] = useTransition();
  const v = vars.find((x) => x.code === variation);

  // The list is loading until an answer for this service (and this retry) has come back.
  const [reload, setReload] = useState(0);
  const [loadedFor, setLoadedFor] = useState("");
  const loadingVars = loadedFor !== `${service}:${reload}`;
  useEffect(() => {
    if (kind !== "data" && kind !== "tv" && kind !== "education") return;
    let live = true;
    billVariationsAction(service)
      .catch(() => [] as Variation[])
      .then((list) => {
        if (!live) return;
        setVars(list);
        setLoadedFor(`${service}:${reload}`);
      });
    return () => {
      live = false;
    };
  }, [kind, service, reload]);

  function pickKind(k: Kind) {
    setKind(k);
    setService(services[k][0]!.id);
    setTarget(k === "airtime" || k === "data" || k === "education" ? phone : "");
    setVars([]);
    setVariation("");
    setCustomer(null);
    setMsg(null);
    setAmount(k === "power" ? "5000" : "500");
  }
  const jamb = service === "jamb";
  const byPhone = kind === "airtime" || kind === "data" || (kind === "education" && !jamb);
  const needsCheck = kind === "tv" || kind === "power" || jamb;
  const price = v && (v.fixed || kind === "data" || kind === "education") ? v.amount : Math.round(Number(amount.replace(/,/g, "")) * 100) || 0;

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5">
      <div className={cn("grid gap-2", services.education?.length ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4")} role="tablist" aria-label="What to pay for">
        {TABS.filter((t) => services[t.k]?.length).map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={kind === t.k} onClick={() => pickKind(t.k)} className={cn("flex flex-col items-center gap-1 rounded-lg py-2 text-xs font-bold", kind === t.k ? "bg-orange text-white" : "bg-field hover:bg-orange-tint")}>
            <span className="text-lg" aria-hidden>
              {t.icon}
            </span>
            {t.name}
          </button>
        ))}
      </div>
      <label className={label}>
        {kind === "airtime" || kind === "data" ? "Network" : "Provider"}
        <select
          value={service}
          onChange={(e) => {
            setService(e.target.value);
            setTarget(kind === "education" ? (e.target.value === "jamb" ? "" : phone) : target);
            setVars([]);
            setVariation("");
            setCustomer(null);
          }}
          className={input}
        >
          {services[kind].map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {kind === "power" && (
        <div className="grid grid-cols-2 gap-2">
          {["prepaid", "postpaid"].map((m) => (
            <button key={m} type="button" onClick={() => { setMeterType(m); setCustomer(null); }} className={cn("h-10 rounded-lg text-sm font-bold capitalize", meterType === m ? "bg-orange text-white" : "bg-field")}>
              {m}
            </button>
          ))}
        </div>
      )}
      <label className={label}>
        {byPhone ? (kind === "education" ? "Phone number (your PIN is also sent here)" : "Phone number") : kind === "tv" ? "Smartcard / IUC number" : jamb ? "JAMB Profile ID" : "Meter number"}
        <input value={target} onChange={(e) => { setTarget(e.target.value); setCustomer(null); }} inputMode="numeric" placeholder={byPhone ? "08031234567" : ""} className={input} />
      </label>
      {needsCheck && (
        <button
          type="button"
          disabled={pending || target.length < 6 || (jamb && !variation)}
          onClick={() =>
            run(async () => {
              setMsg(null);
              const r = await verifyBillAction(service, target, jamb ? variation : meterType);
              if (r.ok) setCustomer(r.name);
              else setMsg({ error: r.error });
            })
          }
          className="h-10 rounded-lg border border-line text-sm font-bold hover:border-orange disabled:opacity-50"
        >
          {customer ? `✓ ${customer}` : "Check the number"}
        </button>
      )}
      {(kind === "data" || kind === "tv" || kind === "education") && (
        <label className={label}>
          {kind === "data" ? "Bundle" : kind === "tv" ? "Package" : "PIN type"}
          <select value={variation} onChange={(e) => { setVariation(e.target.value); if (jamb) setCustomer(null); }} className={input}>
            <option value="">{vars.length ? "Choose…" : loadingVars ? "Loading…" : "None available right now"}</option>
            {vars.map((x) => (
              <option key={x.code} value={x.code}>
                {x.name} · {naira(x.amount)}
              </option>
            ))}
          </select>
          {!loadingVars && !vars.length && (
            <button type="button" onClick={() => setReload((n) => n + 1)} className="w-fit text-xs font-bold text-orange underline">
              Couldn&apos;t load the list. Try again
            </button>
          )}
        </label>
      )}
      {(kind === "airtime" || kind === "power" || (kind === "tv" && v && !v.fixed)) && (
        <label className={label}>
          Amount (₦)
          <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={input} />
          {kind === "airtime" && (
            <span className="mt-1 grid grid-cols-4 gap-1.5">
              {[100, 200, 500, 1000].map((a) => (
                <button key={a} type="button" onClick={() => setAmount(String(a))} className="h-8 rounded-md border border-line text-xs font-semibold hover:border-orange">
                  ₦{a.toLocaleString("en-US")}
                </button>
              ))}
            </span>
          )}
        </label>
      )}
      {!byPhone && (
        <label className={label}>
          Phone number for the receipt
          <input value={receiptPhone} onChange={(e) => setReceiptPhone(e.target.value)} inputMode="tel" placeholder="08031234567" autoComplete="tel" className={input} />
        </label>
      )}
      <span className="text-sm text-muted">
        Wallet {naira(balance)}
        {price > 0 && (
          <>
            {" "}
            · you pay <strong className="text-ink">{naira(price)}</strong>
          </>
        )}
      </span>
      <button
        type="button"
        disabled={pending || !target || (!byPhone && !receiptPhone.trim()) || (needsCheck && !customer) || ((kind === "data" || kind === "tv" || kind === "education") && !v) || price <= 0}
        onClick={() =>
          run(async () => {
            setMsg(null);
            const r = await payBillAction({ service, target, amount: String(price / 100), variation, meterType, phone: byPhone ? target : receiptPhone });
            setMsg(r.ok ? { success: r.message, receipt: r.status === "delivered" ? r.ref : undefined } : { error: r.error });
            router.refresh();
          })
        }
        className="h-12 rounded-xl bg-orange text-base font-extrabold text-white hover:bg-blue disabled:opacity-60"
      >
        {pending ? "Working…" : "Pay now"}
      </button>
      {msg?.error && <p role="alert" className="m-0 rounded-md bg-danger-tint px-3 py-2 text-sm text-danger">{msg.error}</p>}
      {msg?.success && (
        <p role="status" className="m-0 flex flex-col gap-1 break-words rounded-md bg-success-tint px-3 py-2 text-sm text-success">
          {msg.success}
          {msg.receipt && (
            <a href={`/dashboard/bills/receipt/${msg.receipt}`} className="w-fit font-bold text-success underline">
              Print receipt
            </a>
          )}
        </p>
      )}
    </div>
  );
}
