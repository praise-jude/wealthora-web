/**
 * Airtime, data, TV and electricity paid from the Funding wallet through Paybeta (paybeta.ng) or VTpass (vtpass.com).
 * Paybeta is used when PAYBETA_API_KEY is set, else VTpass when VTPASS_API_KEY, VTPASS_PUBLIC_KEY and VTPASS_SECRET_KEY are
 * set; BILLS_PROVIDER=vtpass|paybeta forces one. A Paybeta sandbox key (PB_TEST_) is never used on the live site, so members'
 * real money can't be spent on test payments. WAEC/JAMB PINs are VTpass only. Paybeta payments' request ids start with "PB",
 * so every later check (requery, webhook, sweep) goes to the provider that took the payment.
 *
 * Money first, then the provider: the wallet is debited (ledger vp<id>) with the payment row in one transaction, under the wallet
 * lock. VTpass's answer then marks it delivered, or failed and refunded (ledger vr<id>, once). If the answer is lost or still
 * pending, sweepBills() asks VTpass again later (requery) and finishes it the same way, so money is never taken without delivery.
 * Deposits must be played through first (the same rule as withdrawals), so bills can't be used to cash out unplayed deposits.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { first, get, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock } from "./appwrite.ts";
import { realBalance } from "./betting.ts";
import { sql } from "./sql.ts";
import { turnoverBlock } from "./turnover.ts";
import * as pbApi from "./paybeta.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
/** A Nigerian number as the providers want it: +234 803… or 234803… becomes 0803…; spaces and dashes go. */
const localPhone = (p: string) => p.replace(/[\s()-]/g, "").replace(/^\+?234(?=[789][01]\d{8}$)/, "0");
const vtpassOn = () => Boolean(process.env.VTPASS_API_KEY && process.env.VTPASS_SECRET_KEY && process.env.VTPASS_PUBLIC_KEY);
/** Paybeta for members' bills: a live key, or a sandbox key anywhere but the live site. */
const paybetaOn = () => pbApi.paybetaEnabled() && (!pbApi.paybetaIsTest() || process.env.VERCEL_ENV !== "production");
/** Who takes new payments: "paybeta", "vtpass", or null (bills off). */
export function billsProvider(): "paybeta" | "vtpass" | null {
  const want = (process.env.BILLS_PROVIDER ?? "").trim().toLowerCase();
  if (want === "vtpass") return vtpassOn() ? "vtpass" : null;
  if (want === "paybeta") return paybetaOn() ? "paybeta" : null;
  return paybetaOn() ? "paybeta" : vtpassOn() ? "vtpass" : null;
}
export const billsEnabled = () => billsProvider() !== null;
const isPb = (rid: string) => rid.startsWith("PB");
const API = () => (process.env.VTPASS_URL || "https://vtpass.com/api").replace(/\/$/, "");
export const BILL_MIN = 50 * 100;
export const BILL_MAX = 50_000 * 100;
export const BILL_DAILY = 200_000 * 100;

export type BillKind = "airtime" | "data" | "tv" | "power" | "education";
export const SERVICES: Record<BillKind, { id: string; name: string }[]> = {
  airtime: [{ id: "mtn", name: "MTN" }, { id: "glo", name: "Glo" }, { id: "airtel", name: "Airtel" }, { id: "etisalat", name: "9mobile" }],
  data: [{ id: "mtn-data", name: "MTN data" }, { id: "glo-data", name: "Glo data" }, { id: "airtel-data", name: "Airtel data" }, { id: "etisalat-data", name: "9mobile data" }],
  tv: [{ id: "dstv", name: "DStv" }, { id: "gotv", name: "GOtv" }, { id: "startimes", name: "StarTimes" }],
  power: [
    { id: "ikeja-electric", name: "Ikeja Electric (IKEDC)" }, { id: "eko-electric", name: "Eko Electric (EKEDC)" }, { id: "abuja-electric", name: "Abuja Electric (AEDC)" },
    { id: "ibadan-electric", name: "Ibadan Electric (IBEDC)" }, { id: "enugu-electric", name: "Enugu Electric (EEDC)" }, { id: "portharcourt-electric", name: "Port Harcourt Electric (PHED)" },
    { id: "kano-electric", name: "Kano Electric (KEDCO)" }, { id: "kaduna-electric", name: "Kaduna Electric" }, { id: "jos-electric", name: "Jos Electric (JED)" },
    { id: "benin-electric", name: "Benin Electric (BEDC)" }, { id: "aba-electric", name: "Aba Power" }, { id: "yola-electric", name: "Yola Electric (YEDC)" },
  ],
  education: [{ id: "waec", name: "WAEC Result Checker PIN" }, { id: "waec-registration", name: "WAEC Registration PIN" }, { id: "jamb", name: "JAMB UTME / Direct Entry PIN" }],
};
const kindOf = (service: string): BillKind | null => (Object.keys(SERVICES) as BillKind[]).find((k) => SERVICES[k].some((s) => s.id === service)) ?? null;
const serviceName = (service: string) => Object.values(SERVICES).flat().find((s) => s.id === service)?.name ?? service;

/** Our service ids (VTpass's) to Paybeta's. TV and electricity use the same slugs; anything missing isn't offered on Paybeta. */
const PB_ID: Record<string, string> = {
  mtn: "mtn_vtu", glo: "glo_vtu", airtel: "airtel_vtu", etisalat: "9mobile_vtu",
  "mtn-data": "mtn_data", "glo-data": "glo_data", "airtel-data": "airtel_data", "etisalat-data": "9mobile_data",
  dstv: "dstv", gotv: "gotv", startimes: "startimes",
  "ikeja-electric": "ikeja-electric", "eko-electric": "eko-electric", "abuja-electric": "abuja-electric", "ibadan-electric": "ibadan-electric",
  "enugu-electric": "enugu-electric", "portharcourt-electric": "portharcourt-electric", "kano-electric": "kano-electric",
  "kaduna-electric": "kaduna-electric", "jos-electric": "jos-electric", "benin-electric": "benin-electric", "aba-electric": "aba-electric",
};
/** What members can pay for with the provider in use (empty lists when bills are off). */
export function billServices(): Record<BillKind, { id: string; name: string }[]> {
  const p = billsProvider();
  const out = {} as Record<BillKind, { id: string; name: string }[]>;
  for (const k of Object.keys(SERVICES) as BillKind[]) out[k] = !p ? [] : p === "vtpass" ? SERVICES[k] : SERVICES[k].filter((x) => PB_ID[x.id]);
  return out;
}
const offered = (service: string) => Object.values(billServices()).flat().some((x) => x.id === service);

type BillRow = {
  user_id: string; kind: string; service: string; target: string; variation: string | null; amount: number; charged?: number | null; request_id: string; status: string;
  token: string | null; customer: string | null; note: string | null; created_at: string; updated_at: string;
};

/** VTpass wants request ids starting with the Lagos date and time as YYYYMMDDHHII. */
function requestId(now = Date.now()): string {
  const t = new Date(now + 3_600_000).toISOString(); // Lagos is UTC+1 all year
  return `${t.slice(0, 4)}${t.slice(5, 7)}${t.slice(8, 10)}${t.slice(11, 13)}${t.slice(14, 16)}${randomBytes(6).toString("hex")}`;
}

async function vt(path: string, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { "api-key": process.env.VTPASS_API_KEY ?? "", "Content-Type": "application/json" };
  if (body) headers["secret-key"] = process.env.VTPASS_SECRET_KEY ?? "";
  else headers["public-key"] = process.env.VTPASS_PUBLIC_KEY ?? "";
  const res = await fetch(`${API()}${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45_000) });
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

export type Variation = { code: string; name: string; amount: number; fixed: boolean };

/** Data bundles and TV packages for a service (cached for 10 minutes). */
const varCache = new Map<string, { at: number; v: Variation[] }>();
export async function variations(service: string): Promise<Variation[]> {
  const k = kindOf(service);
  if (!billsEnabled() || !offered(service) || (k !== "data" && k !== "tv" && k !== "education")) return [];
  const hit = varCache.get(`${billsProvider()}:${service}`);
  if (hit && Date.now() - hit.at < 600_000) return hit.v;
  if (billsProvider() === "paybeta") {
    const list = await (k === "tv" ? pbApi.cableBouquets(PB_ID[service]!) : pbApi.dataBundles(PB_ID[service]!)).catch(() => []);
    // Paybeta prices are fixed: the package costs exactly its price.
    const v = list.map((x) => ({ code: x.code, name: x.name, amount: Math.round(x.price * 100), fixed: true }));
    if (v.length) varCache.set(`paybeta:${service}`, { at: Date.now(), v });
    return v;
  }
  const r = await vt(`/service-variations?serviceID=${encodeURIComponent(service)}`).catch(() => ({}));
  const c = (r as { content?: { variations?: unknown[]; varations?: unknown[] } }).content;
  const list = (c?.variations ?? c?.varations ?? []) as { variation_code?: string; name?: string; variation_amount?: string; fixedPrice?: string }[];
  const v = list
    .filter((x) => x.variation_code && x.name)
    .map((x) => ({ code: String(x.variation_code), name: String(x.name).slice(0, 120), amount: Math.round(Number(x.variation_amount ?? 0) * 100), fixed: x.fixedPrice === "Yes" }))
    .filter((x) => x.amount > 0);
  if (v.length) varCache.set(`vtpass:${service}`, { at: Date.now(), v });
  return v;
}

/** Check a meter or smartcard number and get the customer's name before paying. */
export async function verifyCustomer(service: string, number: string, meterType?: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  const k = kindOf(service);
  if (!billsEnabled()) return { ok: false, error: "Bill payments aren't switched on yet." };
  if (k !== "tv" && k !== "power" && service !== "jamb") return { ok: false, error: "Nothing to check for this service." };
  if (!/^\d{6,20}$/.test(number)) return { ok: false, error: k === "tv" ? "Enter the smartcard / IUC number." : service === "jamb" ? "Enter the JAMB Profile ID." : "Enter the meter number." };
  if (!offered(service)) return { ok: false, error: "Pick a provider." };
  if (billsProvider() === "paybeta") {
    const r = await (k === "tv" ? pbApi.validateSmartcard(PB_ID[service]!, number) : pbApi.validateMeter(PB_ID[service]!, number, meterType === "postpaid" ? "postpaid" : "prepaid")).catch(() => ({ ok: false as const, error: "" }));
    return r.ok ? { ok: true, name: r.name } : { ok: false, error: r.error || "That number wasn't found. Check it and try again." };
  }
  const type = k === "power" ? (meterType === "postpaid" ? "postpaid" : "prepaid") : service === "jamb" ? meterType || "utme-no-mock" : null;
  const r = await vt("/merchant-verify", { billersCode: number, serviceID: service, ...(type ? { type } : {}) }).catch(() => ({}));
  const c = (r as { content?: { Customer_Name?: string; error?: string; WrongBillersCode?: boolean } }).content;
  if (!c?.Customer_Name || c.WrongBillersCode) return { ok: false, error: c?.error || "That number wasn't found. Check it and try again." };
  return { ok: true, name: String(c.Customer_Name).slice(0, 100) };
}

export type PayResult = { ok: true; status: "delivered" | "pending"; message: string; token?: string | null; ref?: string } | { ok: false; error: string; ref?: string };

/** Read a VTpass pay or requery answer: delivered, failed, or still pending. */
function readAnswer(r: Record<string, unknown>): { state: "delivered" | "failed" | "pending" | "unknown"; token: string | null; note: string } {
  const code = String(r.code ?? "");
  const tx = (r.content as { transactions?: { status?: string } } | undefined)?.transactions;
  const status = String(tx?.status ?? "").toLowerCase();
  const cards = Array.isArray(r.cards) ? (r.cards as { Serial?: string; Pin?: string }[]).map((c) => `Serial ${c.Serial ?? "-"} PIN ${c.Pin ?? "-"}`).join("; ") : "";
  const token = (cards || r.purchased_code || r.mainToken || r.token || null) as string | null;
  const note = String(r.response_description ?? "").slice(0, 200);
  if (code === "000" && status === "delivered") return { state: "delivered", token: token ? String(token).replace(/^\s*(token|pin)\s*:\s*/i, "").slice(0, 200) : null, note };
  if (status === "failed" || status === "reversed" || code === "016") return { state: "failed", token: null, note };
  // Rejected before anything happened (bad number, low balance on our VTpass account, unknown service, unknown request id).
  if (["087", "011", "012", "013", "014", "015", "017", "018", "019", "021", "022", "023", "024", "025", "026", "027", "028", "030", "031", "032", "034", "035", "040", "083", "085"].includes(code))
    return { state: "failed", token: null, note };
  if (code === "000" || code === "099" || status === "pending" || status === "initiated") return { state: "pending", token: null, note };
  return { state: "unknown", token: null, note };
}

/** The same reading for a Paybeta answer. A failed answer means nothing was delivered, so it is refunded. */
function readPbAnswer(r: pbApi.PbResult): ReturnType<typeof readAnswer> {
  const state = r.status === "successful" ? "delivered" : r.status;
  return { state, token: state === "delivered" ? r.token : null, note: r.message };
}

/** Ask whichever provider took a payment how it ended. */
async function requery(rid: string): Promise<ReturnType<typeof readAnswer>> {
  const unknown = { state: "unknown" as const, token: null, note: "" };
  if (isPb(rid)) return pbApi.paybetaEnabled() ? await pbApi.transactionStatus(rid).then(readPbAnswer, () => unknown) : unknown;
  return vtpassOn() ? readAnswer(await vt("/requery", { request_id: rid }).catch(() => ({}))) : unknown;
}

async function finish(id: string, a: ReturnType<typeof readAnswer>): Promise<void> {
  await withLock(`bill:${id}`, async () => {
    const b = await get<BillRow>("bill_payments", id);
    if (!b || b.status !== "pending") return;
    const at = nowIso();
    if (a.state === "delivered") {
      await transact([
        op.update("bill_payments", id, { status: "delivered", token: a.token, note: a.note, updated_at: at }),
        op.update("ledger_entries", `vp${id}`, { description: `${serviceName(b.service)} · ${b.target}${a.token ? ` · token ${a.token}` : ""}`.slice(0, 290) }),
      ]);
    } else if (a.state === "failed") {
      try {
        await transact([
          op.update("bill_payments", id, { status: "refunded", note: a.note || "Failed at the provider", updated_at: at }),
          op.create("ledger_entries", `vr${id}`, { user_id: b.user_id, wallet: "funding", amount: b.charged ?? b.amount, kind: "bill_refund", status: "completed", ref: `BILL-${b.request_id}-R`, description: `Refund: ${serviceName(b.service)} for ${b.target} didn't go through`.slice(0, 290), provider: isPb(b.request_id) ? "paybeta" : "vtpass", created_at: at }),
          op.create("notifications", newId(), { user_id: b.user_id, title: "Payment refunded", body: `${serviceName(b.service)} for ${b.target} didn't go through, so ${naira(b.charged ?? b.amount)} is back in your wallet.`, read_at: null, created_at: at }),
        ]);
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
    } else await update("bill_payments", id, { note: a.note || null, updated_at: at });
  });
}

export async function payBill(
  userId: string,
  input: { service: string; target: string; amount: number; variation?: string | null; meterType?: string; phone?: string | null },
  turnoverPct: number,
  /**
   * Approved business (reseller) accounts: their own per-payment and daily limits, and discountPct off face value for airtime and
   * data (the provider still gets the full amount; the discount comes out of our provider commission).
   */
  business?: { max: number; daily: number; discountPct?: number },
): Promise<PayResult> {
  const maxPay = business?.max ?? BILL_MAX, daily = business?.daily ?? BILL_DAILY;
  const provider = billsProvider();
  if (!provider) return { ok: false, error: "Airtime and bills aren't switched on yet." };
  const kind = kindOf(input.service);
  if (!kind || !offered(input.service)) return { ok: false, error: "Pick a network or provider." };
  const byPhone = kind === "airtime" || kind === "data" || (kind === "education" && input.service !== "jamb");
  const target = byPhone ? localPhone(input.target) : input.target.replace(/\s+/g, "");
  if (byPhone) {
    if (!/^0[789][01]\d{8}$/.test(target)) return { ok: false, error: "Enter an 11-digit Nigerian phone number, e.g. 08031234567." };
  } else if (!/^\d{6,20}$/.test(target)) return { ok: false, error: kind === "tv" ? "Enter the smartcard / IUC number." : input.service === "jamb" ? "Enter the JAMB Profile ID." : "Enter the meter number." };
  let amount = Math.round(input.amount);
  let variation: string | null = null;
  let label = serviceName(input.service);
  if (kind === "data" || kind === "tv" || kind === "education") {
    const v = (await variations(input.service)).find((x) => x.code === input.variation);
    if (!v) return { ok: false, error: kind === "education" ? "Pick the PIN type." : "Pick a bundle or package." };
    variation = v.code;
    label = `${label} · ${v.name}`;
    if (v.fixed || kind !== "tv") amount = v.amount;
  }
  if (kind === "power") variation = input.meterType === "postpaid" ? "postpaid" : "prepaid";
  // Paybeta needs the customer's name (and, for electricity, address) to pay, and tells us the DisCo's smallest amount: checked
  // here, before any money moves.
  let customer: { name: string; address: string } | null = null;
  if (provider === "paybeta" && (kind === "power" || kind === "tv")) {
    const c = await (kind === "tv"
      ? pbApi.validateSmartcard(PB_ID[input.service]!, target).then((r) => (r.ok ? { ...r, address: "", min: null } : r))
      : pbApi.validateMeter(PB_ID[input.service]!, target, variation === "postpaid" ? "postpaid" : "prepaid")
    ).catch(() => ({ ok: false as const, error: "" }));
    if (!c.ok) return { ok: false, error: c.error || "We couldn't check that number. Try again in a minute." };
    customer = { name: c.name, address: c.address };
    if (c.min && amount < Math.ceil(c.min) * 100) return { ok: false, error: `This meter needs at least ${naira(Math.ceil(c.min) * 100)}.` };
  }
  if (!Number.isInteger(amount) || amount < (kind === "power" ? 1_000 * 100 : BILL_MIN) || amount > maxPay)
    return { ok: false, error: `Amount ${naira(kind === "power" ? 100_000 : BILL_MIN)} to ${naira(maxPay)}.` };
  const notPlayed = await turnoverBlock(userId, turnoverPct);
  if (notPlayed) return { ok: false, error: notPlayed.replace("before they can be withdrawn", "before they can be spent on airtime and bills") };
  const phone = byPhone ? target : localPhone(input.phone ?? "");
  if (!/^0[789][01]\d{8}$/.test(phone)) return { ok: false, error: "Enter your 11-digit phone number for the receipt, e.g. 08031234567." };

  // Resellers pay less than face value for airtime and data (never below 90%).
  const pct = kind === "airtime" || kind === "data" ? Math.min(10, Math.max(0, business?.discountPct ?? 0)) : 0;
  const charged = amount - Math.floor((amount * pct) / 100);
  const id = newId();
  const rid = provider === "paybeta" ? `PB${requestId()}` : requestId();
  const taken = await withLock(`funding:${userId}`, async (): Promise<string | null> => {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const day = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("bill_payments")} WHERE user_id = $1 AND created_at > $2 AND status <> 'refunded'`, [userId, since]);
    if (Number(day.rows[0]!.n) + amount > daily) return `You can pay up to ${naira(daily)} of bills a day.`;
    const balance = await realBalance(userId);
    if (balance < charged) return `Your wallet has ${naira(balance)}, which is less than ${naira(charged)}.`;
    const at = nowIso();
    await transact([
      op.create("bill_payments", id, { user_id: userId, kind, service: input.service, target, variation, amount, request_id: rid, status: "pending", token: null, customer: customer?.name ?? null, note: null, created_at: at, updated_at: at, charged }),
      op.create("ledger_entries", `vp${id}`, { user_id: userId, wallet: "funding", amount: -charged, kind: "bill_payment", status: "completed", ref: `BILL-${rid}`, description: `${label} · ${target}${charged < amount ? ` · reseller price ${naira(charged)}` : ""}`.slice(0, 290), provider, created_at: at }),
    ]);
    return null;
  });
  if (taken) return { ok: false, error: taken };

  let answer: ReturnType<typeof readAnswer> = { state: "unknown", token: null, note: "" };
  try {
    if (provider === "paybeta") {
      const svc = PB_ID[input.service]!, amountNaira = amount / 100;
      answer = readPbAnswer(
        kind === "airtime" ? await pbApi.buyAirtime({ service: svc, phone: target, amountNaira, reference: rid })
        : kind === "data" ? await pbApi.buyData({ service: svc, phone: target, code: variation!, amountNaira, reference: rid })
        : kind === "tv" ? await pbApi.buyCable({ service: svc, smartCardNumber: target, packageCode: variation!, amountNaira, customerName: customer!.name, reference: rid })
        : await pbApi.buyElectricity({ service: svc, meterNumber: target, meterType: variation === "postpaid" ? "postpaid" : "prepaid", amountNaira, customerName: customer!.name, customerAddress: customer!.address, reference: rid }),
      );
    } else {
    const r = await vt("/pay", {
      request_id: rid, serviceID: input.service, amount: amount / 100, phone,
      ...(kind === "airtime" ? {} : kind === "education" && input.service !== "jamb" ? { variation_code: variation, quantity: 1 } : { billersCode: target, variation_code: variation }),
      ...(kind === "tv" ? { subscription_type: "change", quantity: 1 } : {}),
    });
    answer = readAnswer(r);
    }
  } catch {
    // No answer (timeout, network): leave it pending; sweepBills asks the provider what happened.
  }
  await finish(id, answer);
  const b = (await get<BillRow>("bill_payments", id))!;
  if (b.status === "delivered") return { ok: true, status: "delivered", message: `${label} for ${target}: done!${b.token ? ` ${kind === "education" ? "Your PIN" : "Your token"}: ${b.token}` : ""}`, token: b.token, ref: id };
  if (b.status === "refunded") return { ok: false, error: `${label} didn't go through${b.note ? ` (${b.note})` : ""}. ${naira(amount)} is back in your wallet.` };
  return { ok: true, status: "pending", message: "The provider is still processing it. We'll update you here in a few minutes; if it fails, the money comes straight back.", ref: id };
}

/**
 * VTpass webhook: a pending payment changed. The message carries no signature, so it is never trusted: only its request id is
 * used, and the real status comes from asking VTpass (requery). Returns whether a payment was finished.
 */
export async function refreshBill(requestId: string): Promise<boolean> {
  if (!/^(PB)?\d{12}[A-Za-z0-9]{1,48}$/.test(requestId)) return false;
  const b = await first<BillRow>("bill_payments", [Q.equal("request_id", requestId)]);
  if (!b || b.status !== "pending") return false;
  const a = await requery(requestId);
  if (a.state !== "delivered" && a.state !== "failed") return false;
  await finish(b.$id, a);
  return true;
}

/** Ask VTpass about payments still pending (older than 2 minutes) and finish them. Returns how many changed. */
export async function sweepBills(now = Date.now()): Promise<number> {
  if (!vtpassOn() && !pbApi.paybetaEnabled()) return 0;
  const rows = await listAll<BillRow>("bill_payments", [Q.equal("status", "pending"), Q.lt("created_at", new Date(now - 120_000).toISOString()), Q.limit(100)]);
  let n = 0;
  for (const b of rows) {
    const a = await requery(b.request_id);
    if (a.state === "delivered" || a.state === "failed") {
      await finish(b.$id, a);
      n++;
    }
  }
  return n;
}

/**
 * Send airtime paid by the house (rewards: no member wallet is touched). Returns the request id and what VTpass said; a lost answer
 * comes back "unknown" and is settled later with airtimeStatus().
 */
export async function sendHouseAirtime(network: string, phone: string, amountKobo: number): Promise<{ requestId: string; state: "delivered" | "failed" | "pending" | "unknown"; note: string }> {
  const provider = billsProvider();
  const rid = provider === "paybeta" ? `PB${requestId()}` : requestId();
  if (!provider || !SERVICES.airtime.some((x) => x.id === network) || !/^0[789][01]\d{8}$/.test(phone)) return { requestId: rid, state: "failed", note: "Not available" };
  try {
    const a = provider === "paybeta"
      ? readPbAnswer(await pbApi.buyAirtime({ service: PB_ID[network]!, phone, amountNaira: amountKobo / 100, reference: rid }))
      : readAnswer(await vt("/pay", { request_id: rid, serviceID: network, amount: amountKobo / 100, phone }));
    return { requestId: rid, state: a.state, note: a.note };
  } catch {
    return { requestId: rid, state: "unknown", note: "" };
  }
}
/** What happened to an earlier request (requery). */
export async function airtimeStatus(requestId: string): Promise<"delivered" | "failed" | "pending" | "unknown"> {
  return (await requery(requestId)).state;
}

/** VTpass account check for Auto-repair: are the keys accepted, and how much is left in the VTpass wallet (kobo)? */
export async function vtpassHealth(): Promise<{ ok: true; balance: number } | { ok: false; error: string } | null> {
  if (!vtpassOn()) return null;
  const r = (await vt("/balance").catch(() => ({}))) as { code?: unknown; contents?: { balance?: string }; message?: string };
  if (r.contents?.balance === undefined) return { ok: false, error: r.message ? String(r.message) : "no answer" };
  return { ok: true, balance: Math.round(Number(r.contents.balance) * 100) };
}

/** One payment, for its owner (reseller API status checks). */
export async function billById(userId: string, id: string): Promise<BillView | null> {
  const b = await get<BillRow>("bill_payments", id);
  if (!b || b.user_id !== userId) return null;
  return { id: b.$id, kind: b.kind, service: serviceName(b.service), target: b.target, amount: b.amount, status: b.status, token: b.token, note: b.note, createdAt: b.created_at };
}

/** Everything a printed receipt shows, for the payment's owner only. The bundle/package name is looked up from its code. */
export type BillReceiptView = BillView & { reference: string; customer: string | null; plan: string | null; paid: number; updatedAt: string };
export async function billReceipt(userId: string, id: string): Promise<BillReceiptView | null> {
  const b = await get<BillRow>("bill_payments", id).catch(() => null);
  if (!b || b.user_id !== userId) return null;
  let plan: string | null = null;
  if (b.kind === "power") plan = b.variation === "postpaid" ? "Postpaid" : "Prepaid";
  else if (b.variation) plan = (await variations(b.service).catch(() => [])).find((v) => v.code === b.variation)?.name ?? b.variation;
  return {
    id: b.$id, kind: b.kind, service: serviceName(b.service), target: b.target, amount: b.amount, status: b.status, token: b.token, note: b.note, createdAt: b.created_at,
    reference: b.request_id, customer: b.customer, plan, paid: b.charged ?? b.amount, updatedAt: b.updated_at,
  };
}

export type BillView = { id: string; kind: string; service: string; target: string; amount: number; status: string; token: string | null; note: string | null; createdAt: string };
export async function myBills(userId: string, limit = 15): Promise<BillView[]> {
  const { rows } = await list<BillRow>("bill_payments", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((b) => ({ id: b.$id, kind: b.kind, service: serviceName(b.service), target: b.target, amount: b.amount, status: b.status, token: b.token, note: b.note, createdAt: b.created_at }));
}
