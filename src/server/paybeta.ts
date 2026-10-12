import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paybeta (paybeta.ng) — money-OUT VTU & bill payments: airtime, data bundles, gaming/betting top-ups, electricity, cable.
 * Server-side only by convention (like bills.ts): it holds the secret key and spends the house wallet. This is NOT a
 * deposit gateway: member deposits still go through Paystack (see paystack.ts). Paybeta only ever spends our own wallet.
 *
 * Auth: the API key (PAYBETA_API_KEY) goes in the `P-API-KEY` header; it also picks the host (PB_TEST_… -> sandbox,
 * pb_live_… -> production; PAYBETA_URL overrides). The separate SECRET key (PAYBETA_SECRET_KEY) only signs webhooks.
 *
 * Every call returns a normalised result and never throws on a provider error — the caller decides what to do — so a
 * change in Paybeta's shape or a slow answer is "unknown", not a crash. Plain TypeScript so it also runs from scripts.
 */
const SANDBOX = "https://api.sandbox.paybeta.ng";
const LIVE = "https://api.paybeta.ng";

const KEY = () => (process.env.PAYBETA_API_KEY ?? "").trim();
/** The webhook signing key (Paybeta's "secret key") — distinct from the API key used in the P-API-KEY header. */
const SECRET = () => (process.env.PAYBETA_SECRET_KEY ?? "").trim() || KEY();
/** Test keys talk to the sandbox, live keys to production, unless PAYBETA_URL is set explicitly. */
export const paybetaUrl = (): string => {
  const override = (process.env.PAYBETA_URL ?? "").trim();
  if (override) return override.replace(/\/$/, "");
  return KEY().startsWith("PB_TEST_") ? SANDBOX : LIVE;
};
export const paybetaEnabled = () => Boolean(KEY());
/** True when the configured key is a sandbox/test key (so the UI can warn it won't move real value). */
export const paybetaIsTest = () => KEY().startsWith("PB_TEST_");

/** Every Paybeta answer: status is successful | failed | pending; data holds the provider's transaction detail. */
export type PbResult = {
  status: "successful" | "failed" | "pending" | "unknown";
  message: string;
  reference: string;
  amount: number | null;
  chargedAmount: number | null;
  commission: number | null;
  transactionId: string | null;
  token: string | null;
  raw: Record<string, unknown>;
};

async function pb(path: string, body: unknown): Promise<Record<string, unknown>> {
  const res = await fetch(paybetaUrl() + path, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "P-API-KEY": KEY() },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  return ((await res.json().catch(() => ({}))) as Record<string, unknown>) ?? {};
}

/** Normalise a Paybeta purchase/status answer into the shape the rest of the app reasons about. */
export function readPb(r: Record<string, unknown>, reference: string): PbResult {
  const status = String(r.status ?? "").toLowerCase();
  const d = (r.data ?? {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => {
    // Paybeta sometimes sends amounts as strings, even with thousands separators ("1,000.00").
    if (v == null || v === "") return null;
    const n = Number(String(v).replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const state: PbResult["status"] =
    status === "successful" ? "successful"
    : status === "failed" ? "failed"
    : status === "pending" ? "pending"
    : // The transaction/query answer puts the outcome in data.paymentStatus ("Delivered"/"Failed"/"Pending").
      String(d.paymentStatus ?? "").toLowerCase() === "delivered" ? "successful"
    : String(d.paymentStatus ?? "").toLowerCase() === "failed" ? "failed"
    : String(d.paymentStatus ?? "").toLowerCase() === "pending" ? "pending"
    : "unknown";
  const token = (d.token ?? d.voucher ?? d.pin ?? null) as string | null;
  return {
    status: state,
    message: String(r.message ?? "").slice(0, 200),
    reference: String(d.reference ?? reference),
    amount: num(d.amount),
    chargedAmount: num(d.chargedAmount),
    commission: num(d.commission),
    transactionId: d.transactionId == null ? null : String(d.transactionId),
    token: token && token !== "0" ? String(token).slice(0, 200) : null,
    raw: r,
  };
}

/** Buy airtime. service is a Paybeta VTU service id (mtn_vtu, glo_vtu, airtel_vtu, 9mobile_vtu); amount is in naira. */
export function buyAirtime(p: { service: string; phone: string; amountNaira: number; reference: string }): Promise<PbResult> {
  return pb("/v2/airtime/purchase", { service: p.service, phoneNumber: p.phone, amount: p.amountNaira, reference: p.reference }).then((r) => readPb(r, p.reference));
}

/** Buy a data bundle. code is the provider's bundle/variation code (e.g. "MT1"); amount is in naira. */
export function buyData(p: { service: string; phone: string; code: string; amountNaira: number; reference: string }): Promise<PbResult> {
  return pb("/v2/data-bundle/purchase", { service: p.service, phoneNumber: p.phone, code: p.code, amount: p.amountNaira, reference: p.reference }).then((r) => readPb(r, p.reference));
}

/** Fund a sports-betting account (Bet9ja, 1xBet, BetKing, …). customerId is the betting user id. */
export function buyGaming(p: { service: string; customerId: string; customerName: string; amountNaira: number; reference: string }): Promise<PbResult> {
  return pb("/v2/gaming/purchase", { service: p.service, customerId: p.customerId, customerName: p.customerName, amount: p.amountNaira, reference: p.reference }).then((r) => readPb(r, p.reference));
}

/** Ask Paybeta how an earlier reference ended (webhooks may be missed, so we can always re-check). */
export function transactionStatus(reference: string): Promise<PbResult> {
  return pb("/v2/transaction/query", { reference }).then((r) => readPb(r, reference));
}

/** Paybeta wallet balance for Auto-repair / System Health. Returns kobo, or an error. GET /v2/wallet/balance. */
export async function paybetaBalance(): Promise<{ ok: true; balanceKobo: number; lienKobo: number } | { ok: false; error: string }> {
  if (!paybetaEnabled()) return { ok: false, error: "not configured" };
  let r: Record<string, unknown>;
  try {
    const res = await fetch(paybetaUrl() + "/v2/wallet/balance", {
      method: "GET",
      headers: { Accept: "application/json", "Content-Type": "application/json", "P-API-KEY": KEY() },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    r = ((await res.json().catch(() => ({}))) as Record<string, unknown>) ?? {};
  } catch {
    r = {};
  }
  const d = (r.data ?? {}) as Record<string, unknown>;
  const num = (v: unknown): number | null => {
    if (v == null || v === "") return null;
    const n = Number(String(v).replace(/,/g, ""));
    return Number.isFinite(n) ? n : null;
  };
  const bal = num(d.availableBalance ?? d.balance ?? d.walletBalance);
  if (bal == null) return { ok: false, error: String(r.message ?? "no answer").slice(0, 120) };
  return { ok: true, balanceKobo: Math.round(bal * 100), lienKobo: Math.round((num(d.lienAmount) ?? 0) * 100) };
}

/**
 * Webhook authenticity. Paybeta signs the callback with HMAC-SHA256 where the KEY is our secret key and the DATA is the
 * transaction reference (data.reference) — not the whole body. The hex digest arrives in the `Signature` header. We
 * recompute it from the reference we parsed out of the body and compare in constant time.
 */
export function validWebhookSignature(reference: string, signature: string | null): boolean {
  const secret = SECRET();
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(reference).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature.trim(), "hex");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Paybeta VTU service ids we surface, grouped for the UI. Names match what members recognise. */
export const PB_SERVICES = {
  airtime: [
    { id: "mtn_vtu", name: "MTN" },
    { id: "glo_vtu", name: "Glo" },
    { id: "airtel_vtu", name: "Airtel" },
    { id: "9mobile_vtu", name: "9mobile" },
  ],
  gaming: [
    { id: "bet9ja", name: "Bet9ja" },
    { id: "1xbet", name: "1xBet" },
    { id: "betking", name: "BetKing" },
    { id: "bangbet", name: "Bangbet" },
    { id: "betway", name: "Betway" },
  ],
} as const;

