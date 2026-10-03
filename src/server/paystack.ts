import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Paystack (NGN cards, bank transfer, USSD). Enabled when PAYSTACK_SECRET_KEY is set.
 * PAYSTACK_API_URL can point at a local mock for testing (defaults to the real API).
 */
const API = () => (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/$/, "");
const KEY = () => process.env.PAYSTACK_SECRET_KEY ?? "";

export const paystackEnabled = () => Boolean(KEY());

async function ps<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(API() + path, {
    method,
    headers: { Authorization: `Bearer ${KEY()}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
  if (!res.ok || !json?.status) throw new Error(`Paystack ${path}: ${json?.message ?? res.status}`);
  return json.data as T;
}

export function initializeTransaction(p: { email: string; amountKobo: number; reference: string; callbackUrl: string; userId: string }) {
  return ps<{ authorization_url: string; reference: string }>("POST", "/transaction/initialize", {
    email: p.email,
    amount: p.amountKobo,
    currency: "NGN",
    reference: p.reference,
    callback_url: p.callbackUrl,
    metadata: { user_id: p.userId },
  });
}

export type Verified = { status: string; amount: number; currency: string; reference: string; channel?: string };

/** Ask Paystack directly whether a payment succeeded. We never trust a payment status that arrives from the browser. */
export function verifyTransaction(reference: string) {
  return ps<Verified>("GET", `/transaction/verify/${encodeURIComponent(reference)}`);
}

/** Webhook authenticity: HMAC-SHA512 of the raw body, keyed with the secret key, compared in constant time. */
export function validSignature(rawBody: string, signature: string | null): boolean {
  if (!signature || !KEY()) return false;
  const expected = createHmac("sha512", KEY()).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}
