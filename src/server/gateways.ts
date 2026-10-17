import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { initializeTransaction, paystackEnabled, verifyTransaction } from "./paystack";

/**
 * Online payment gateways for naira deposits. Each one is switched on by its keys in the server environment, and the money
 * settles into the company bank account set in that provider's own dashboard:
 *   Paystack     PAYSTACK_SECRET_KEY                                       webhook /api/webhooks/paystack
 *   Flutterwave  FLW_SECRET_KEY + FLW_SECRET_HASH (the "secret hash")      webhook /api/webhooks/flutterwave
 *   Korapay      KORAPAY_SECRET_KEY                                        webhook /api/webhooks/korapay (sent per payment)
 *   Monnify      MONNIFY_API_KEY + MONNIFY_SECRET_KEY + MONNIFY_CONTRACT   webhook /api/webhooks/monnify
 * Test keys (FLWSECK_TEST, sk_test_, Monnify sandbox) are ignored on the live site, so a sandbox key can never take real deposits.
 * Whatever the gateway, a deposit is credited only after we ask the provider directly that it succeeded for the exact amount.
 */
export type Gateway = "paystack" | "flutterwave" | "korapay" | "monnify";
export const GATEWAY_NAMES: Record<Gateway, string> = { paystack: "Paystack", flutterwave: "Flutterwave", korapay: "Korapay", monnify: "Monnify" };

const live = () => process.env.VERCEL_ENV === "production";
const env = (k: string) => process.env[k]?.trim() ?? "";
const flwKey = () => env("FLW_SECRET_KEY");
const koraKey = () => env("KORAPAY_SECRET_KEY");
const monnifyBase = () => (env("MONNIFY_BASE_URL") || "https://api.monnify.com").replace(/\/$/, "");

const enabled: Record<Gateway, () => boolean> = {
  paystack: paystackEnabled,
  flutterwave: () => Boolean(flwKey() && env("FLW_SECRET_HASH")) && !(live() && /_TEST/i.test(flwKey())),
  korapay: () => Boolean(koraKey()) && !(live() && /^sk_test_/i.test(koraKey())),
  monnify: () => Boolean(env("MONNIFY_API_KEY") && env("MONNIFY_SECRET_KEY") && env("MONNIFY_CONTRACT")) && !(live() && /sandbox/i.test(monnifyBase())),
};

export type PayCurrency = "NGN" | "GHS" | "KES";
/** Which money each gateway takes here: cedis (Ghana mobile money) and shillings (M-Pesa) only through Flutterwave and Korapay. */
const CURRENCIES: Record<Gateway, PayCurrency[]> = { paystack: ["NGN"], monnify: ["NGN"], flutterwave: ["NGN", "GHS", "KES"], korapay: ["NGN", "GHS", "KES"] };

/** The gateways that can take payments in `currency` right now, in the order members see them. */
export const activeGateways = (currency: PayCurrency = "NGN"): Gateway[] =>
  (["paystack", "flutterwave", "korapay", "monnify"] as Gateway[]).filter((g) => enabled[g]() && CURRENCIES[g].includes(currency));
export const gatewayEnabled = (g: string): g is Gateway => g in enabled && enabled[g as Gateway]();
export const anyGateway = () => activeGateways().length > 0;

/** Every gateway with whether it's connected, for Admin → Payments. */
export const gatewayStatus = () => (Object.keys(enabled) as Gateway[]).map((g) => ({ id: g, name: GATEWAY_NAMES[g], connected: enabled[g]() }));

/** amountMinor is in the smallest unit of `currency` (kobo, pesewas, cents). */
type Start = { email: string; name: string; amountMinor: number; currency: PayCurrency; reference: string; returnUrl: string; webhookUrl: string; userId: string };
const FLW_OPTIONS: Record<PayCurrency, string> = { NGN: "card,banktransfer,ussd", GHS: "mobilemoneyghana,card", KES: "mpesa,card" };
export type Verified = { ok: boolean; amountMinor: number; currency: string; channel: string | null };

async function call<T>(url: string, init: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    body: init.json === undefined ? undefined : JSON.stringify(init.json),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as T | null;
  if (!json) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return json;
}
const naira = (kobo: number) => Math.round(kobo) / 100;
const kobo = (amount: unknown) => Math.round(Number(amount) * 100);

// ---- Flutterwave (v3 Standard checkout) ----
async function flwStart(p: Start): Promise<string> {
  const j = await call<{ status?: string; message?: string; data?: { link?: string } }>("https://api.flutterwave.com/v3/payments", {
    method: "POST",
    headers: { Authorization: `Bearer ${flwKey()}` },
    json: {
      tx_ref: p.reference, amount: naira(p.amountMinor), currency: p.currency, payment_options: FLW_OPTIONS[p.currency], redirect_url: p.returnUrl,
      customer: { email: p.email, name: p.name }, customizations: { title: "Wealthora Bet deposit" }, meta: { user_id: p.userId },
    },
  });
  if (j.status !== "success" || !j.data?.link) throw new Error(`Flutterwave: ${j.message ?? "no checkout link"}`);
  return j.data.link;
}
async function flwVerify(reference: string): Promise<Verified> {
  const j = await call<{ status?: string; data?: { status?: string; amount?: number; currency?: string; payment_type?: string } }>(
    `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    { method: "GET", headers: { Authorization: `Bearer ${flwKey()}` } },
  );
  const d = j.data;
  return { ok: j.status === "success" && d?.status === "successful", amountMinor: kobo(d?.amount ?? 0), currency: d?.currency ?? "", channel: d?.payment_type ?? null };
}

// ---- Korapay (checkout redirect) ----
async function koraStart(p: Start): Promise<string> {
  const j = await call<{ status?: boolean; message?: string; data?: { checkout_url?: string } }>("https://api.korapay.com/merchant/api/v1/charges/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${koraKey()}` },
    json: {
      reference: p.reference, amount: naira(p.amountMinor), currency: p.currency, redirect_url: p.returnUrl, notification_url: p.webhookUrl,
      customer: { email: p.email, name: p.name }, narration: "Wealthora Bet deposit", metadata: { user_id: p.userId },
    },
  });
  if (!j.status || !j.data?.checkout_url) throw new Error(`Korapay: ${j.message ?? "no checkout link"}`);
  return j.data.checkout_url;
}
async function koraVerify(reference: string): Promise<Verified> {
  const j = await call<{ status?: boolean; data?: { status?: string; amount?: number | string; currency?: string; payment_method?: string } }>(
    `https://api.korapay.com/merchant/api/v1/charges/${encodeURIComponent(reference)}`,
    { method: "GET", headers: { Authorization: `Bearer ${koraKey()}` } },
  );
  const d = j.data;
  return { ok: Boolean(j.status) && d?.status === "success", amountMinor: kobo(d?.amount ?? 0), currency: d?.currency ?? "", channel: d?.payment_method ?? null };
}

// ---- Monnify (checkout redirect; a short-lived login token per call) ----
let monnifyToken: { token: string; until: number } | null = null;
async function monnifyAuth(): Promise<string> {
  if (monnifyToken && monnifyToken.until > Date.now()) return monnifyToken.token;
  const basic = Buffer.from(`${env("MONNIFY_API_KEY")}:${env("MONNIFY_SECRET_KEY")}`).toString("base64");
  const j = await call<{ requestSuccessful?: boolean; responseMessage?: string; responseBody?: { accessToken?: string; expiresIn?: number } }>(`${monnifyBase()}/api/v1/auth/login`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
  });
  if (!j.requestSuccessful || !j.responseBody?.accessToken) throw new Error(`Monnify login: ${j.responseMessage ?? "refused"}`);
  monnifyToken = { token: j.responseBody.accessToken, until: Date.now() + Math.max(60, (j.responseBody.expiresIn ?? 300) - 60) * 1000 };
  return monnifyToken.token;
}
async function monnifyStart(p: Start): Promise<string> {
  const j = await call<{ requestSuccessful?: boolean; responseMessage?: string; responseBody?: { checkoutUrl?: string } }>(`${monnifyBase()}/api/v1/merchant/transactions/init-transaction`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await monnifyAuth()}` },
    json: {
      amount: naira(p.amountMinor), customerName: p.name, customerEmail: p.email, paymentReference: p.reference, paymentDescription: "Wealthora Bet deposit",
      currencyCode: "NGN", contractCode: env("MONNIFY_CONTRACT"), redirectUrl: p.returnUrl, paymentMethods: ["CARD", "ACCOUNT_TRANSFER", "USSD"],
    },
  });
  if (!j.requestSuccessful || !j.responseBody?.checkoutUrl) throw new Error(`Monnify: ${j.responseMessage ?? "no checkout link"}`);
  return j.responseBody.checkoutUrl;
}
async function monnifyVerify(reference: string): Promise<Verified> {
  const j = await call<{ requestSuccessful?: boolean; responseBody?: { paymentStatus?: string; amountPaid?: number; currencyCode?: string; paymentMethod?: string } }>(
    `${monnifyBase()}/api/v2/merchant/transactions/query?paymentReference=${encodeURIComponent(reference)}`,
    { method: "GET", headers: { Authorization: `Bearer ${await monnifyAuth()}` } },
  );
  const d = j.responseBody;
  return { ok: Boolean(j.requestSuccessful) && d?.paymentStatus === "PAID", amountMinor: kobo(d?.amountPaid ?? 0), currency: d?.currencyCode ?? "NGN", channel: d?.paymentMethod?.toLowerCase() ?? null };
}

/** Open the provider's secure checkout; returns the page to send the member to. */
export async function startPayment(g: Gateway, p: Start): Promise<string> {
  if (!CURRENCIES[g].includes(p.currency)) throw new Error(`${GATEWAY_NAMES[g]} doesn't take ${p.currency} here`);
  if (g === "paystack") return (await initializeTransaction({ email: p.email, amountKobo: p.amountMinor, reference: p.reference, callbackUrl: p.returnUrl, userId: p.userId })).authorization_url;
  if (g === "flutterwave") return flwStart(p);
  if (g === "korapay") return koraStart(p);
  return monnifyStart(p);
}

/** Ask the provider directly how a payment ended. Never trusts anything the browser says. */
export async function verifyPayment(g: Gateway, reference: string): Promise<Verified> {
  if (g === "paystack") {
    const v = await verifyTransaction(reference);
    return { ok: v.status === "success", amountMinor: v.amount, currency: v.currency, channel: v.channel ?? null };
  }
  if (g === "flutterwave") return flwVerify(reference);
  if (g === "korapay") return koraVerify(reference);
  return monnifyVerify(reference);
}

// ---- Webhook authenticity (constant-time comparisons) ----
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
/** Flutterwave sends the "secret hash" you set in its dashboard back in the verif-hash header. */
export const validFlutterwave = (header: string | null) => Boolean(header && env("FLW_SECRET_HASH") && same(header, env("FLW_SECRET_HASH")));
/** Korapay: HMAC-SHA256 of the JSON of `data`, keyed with the secret key. */
export const validKorapay = (data: unknown, header: string | null) =>
  Boolean(header && koraKey() && same(header, createHmac("sha256", koraKey()).update(JSON.stringify(data)).digest("hex")));
/** Monnify: HMAC-SHA512 of the raw body, keyed with the secret key. */
export const validMonnify = (raw: string, header: string | null) =>
  Boolean(header && env("MONNIFY_SECRET_KEY") && same(header, createHmac("sha512", env("MONNIFY_SECRET_KEY")).update(raw).digest("hex")));
