/**
 * Instant withdrawals through Korapay Payouts (or Paystack Transfers while Korapay isn't connected). An approved bank withdrawal
 * is paid out by the provider: the account number is first checked against the account name the member gave (a mismatch is
 * refused), then a transfer is sent and the withdrawal shows as processing. The provider's transfer.success / transfer.failed
 * (/ transfer.reversed) webhooks finish it: paid, or the money goes back to the member's Funding wallet. Transfer references are
 * fixed per withdrawal, so a withdrawal can never be sent twice.
 *
 * Korapay: KORAPAY_SECRET_KEY, a funded Korapay balance; its webhook comes to /api/webhooks/korapay (sent with each payout).
 * Paystack: PAYSTACK_SECRET_KEY, transfers enabled on the account, and "OTP for transfers" switched off there.
 */
import { get, isConflict, newId, nowIso, op, transact, withLock } from "./appwrite.ts";
import { BANKS } from "../lib/nigeria.ts";
import { FixedIpNotSent, fixedIpRequest, viaFixedIp } from "./fixedip.ts";
const paystackEnabled = () => Boolean(process.env.PAYSTACK_SECRET_KEY);
// The same rule as deposits (gateways.ts): a test key never pays out on the live site.
const koraKey = () => (process.env.KORAPAY_SECRET_KEY ?? "").trim();
const korapayEnabled = () => Boolean(koraKey()) && !(process.env.VERCEL_ENV === "production" && /^sk_test_/i.test(koraKey()));

export type PayoutProvider = "korapay" | "paystack";
export const PAYOUT_NAMES: Record<PayoutProvider, string> = { korapay: "Korapay", paystack: "Paystack" };
/** Who sends bank payouts: Korapay first (deposits already run on it), else Paystack, else nobody (paid by hand). */
export const payoutProvider = (): PayoutProvider | null => (korapayEnabled() ? "korapay" : paystackEnabled() ? "paystack" : null);

const API = () => (process.env.PAYSTACK_API_URL || "https://api.paystack.co").replace(/\/$/, "");
async function ps<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(API() + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY ?? ""}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  const json = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
  if (!res.ok || !json?.status) throw new Error(json?.message ?? `Paystack answered ${res.status}`);
  return json.data as T;
}

const KORA = "https://api.korapay.com/merchant/api/v1";
/** A Korapay call. A 5xx or timeout is "unknown" (the payout may have gone), never "failed": Korapay says to check before retrying. */
class KoraUnknown extends Error {}
async function kora<T>(method: "GET" | "POST", path: string, body?: unknown, key = koraKey()): Promise<T> {
  const headers = { Authorization: `Bearer ${(key ?? "").trim()}`, "Content-Type": "application/json" };
  const payload = body ? JSON.stringify(body) : undefined;
  let status: number;
  let text: string;
  try {
    // Through the fixed-IP proxy when FIXED_IP_PROXY_URL is set (Korapay's payout IP whitelist), else directly.
    if (viaFixedIp()) ({ status, text } = await fixedIpRequest(KORA + path, { method, headers, body: payload, timeoutMs: 30_000 }));
    else {
      const res = await fetch(KORA + path, { method, headers, body: payload, signal: AbortSignal.timeout(30_000) });
      status = res.status;
      text = await res.text();
    }
  } catch (e) {
    // The proxy failed before anything reached Korapay: a plain failure (nothing was paid), safe to try again.
    if (e instanceof FixedIpNotSent) throw new Error(e.message);
    throw new KoraUnknown(e instanceof Error ? e.message : "no answer");
  }
  if (status >= 500) throw new KoraUnknown(`Korapay answered ${status}`);
  let json: { status?: boolean; message?: string; data?: unknown } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null; // not JSON
  }
  if (!json?.status) {
    // A validation error names the fields in data: { field: { message } }. Shown so the admin sees what Korapay wants.
    const fields = json?.data && typeof json.data === "object" ? Object.values(json.data as Record<string, { message?: string }>).map((f) => f?.message).filter(Boolean) : [];
    throw new Error([json?.message ?? `Korapay answered ${status}`, ...fields].join(" "));
  }
  return json.data as T;
}

/** The Korapay naira balance (kobo): available pays out withdrawals; pending is deposits not yet settled. GET /balances. */
export async function korapayBalance(): Promise<{ ok: true; availableKobo: number; pendingKobo: number } | { ok: false; error: string }> {
  if (!korapayEnabled()) return { ok: false, error: "Korapay isn't connected." };
  try {
    const d = await kora<Record<string, { available_balance?: unknown; pending_balance?: unknown }>>("GET", "/balances");
    const ngn = d?.NGN ?? d?.ngn;
    if (!ngn) return { ok: false, error: "no naira balance in Korapay's answer" };
    const kobo = (v: unknown) => Math.round(Number(String(v ?? 0).replace(/,/g, "")) * 100) || 0;
    return { ok: true, availableKobo: kobo(ngn.available_balance), pendingKobo: kobo(ngn.pending_balance) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "no answer" };
  }
}

type Bank = { name: string; code: string };
const FINTECHS: Bank[] = [
  { name: "Moniepoint Microfinance Bank", code: "50515" }, { name: "OPay", code: "100004" }, { name: "PalmPay", code: "100033" }, { name: "Kuda Microfinance Bank", code: "090267" },
  { name: "Paga", code: "100002" }, { name: "VFD Microfinance Bank", code: "090110" }, { name: "FairMoney Microfinance Bank", code: "090551" },
];
const banks: Partial<Record<PayoutProvider, { at: number; list: Bank[] }>> = {};
async function bankList(p: PayoutProvider): Promise<Bank[]> {
  const hit = banks[p];
  if (hit && Date.now() - hit.at < 24 * 3_600_000) return hit.list;
  let list: Bank[];
  if (p === "paystack") list = await ps<Bank[]>("GET", "/bank?country=nigeria&perPage=200");
  else {
    // Korapay's bank list wants its public key. Without it: the CBN banks plus the fintechs whose codes Korapay's account
    // check accepts (each tested against /misc/banks/resolve, Nov 2026).
    const get = (key: string) => kora<{ name: string; code: string }[]>("GET", "/misc/banks?countryCode=NG", undefined, key);
    const pk = (process.env.KORAPAY_PUBLIC_KEY ?? "").trim();
    list = pk ? (await get(pk).catch(() => [])).map((b) => ({ name: String(b.name).trim(), code: String(b.code).trim() })) : [];
    if (!list.length) list = [...BANKS, ...FINTECHS];
  }
  banks[p] = { at: Date.now(), list };
  return list;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !["bank", "plc", "limited", "ltd", "nigeria", "of", "the", "mfb", "microfinance"].includes(w));
const ALIAS: Record<string, string> = {
  gtb: "guaranty trust", gtbank: "guaranty trust", gtco: "guaranty trust", uba: "united bank for africa", fcmb: "first city monumental", fbn: "first bank",
  monipoint: "moniepoint", moniepoint: "moniepoint", monie: "moniepoint", opay: "opay", palmpay: "palmpay", kuda: "kuda",
};
/** Find the provider's bank for the name a member typed ("GTBank", "Access", "first bank", "monipoint"…). */
export async function findBank(typed: string, p: PayoutProvider = payoutProvider() ?? "paystack"): Promise<Bank | null> {
  const list = await bankList(p);
  const t = typed.trim().toLowerCase();
  const want = words(ALIAS[t.replace(/\s/g, "")] ?? t);
  return list.find((b) => b.name.toLowerCase() === t) ?? list.find((b) => want.length > 0 && want.every((w) => words(b.name).includes(w))) ?? null;
}

/** Same person? Every word of the shorter name must appear in the other (order and middle names don't matter). */
export function namesAgree(given: string, onAccount: string): boolean {
  const a = words(given), b = words(onAccount);
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 2 && short.every((w) => long.some((x) => sameWord(w, x)));
}
/** The same word, allowing a plural or one letter's typo in longer words ("concept" / "concepts", "jude" / "jude"). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** The name the bank holds for an account. */
async function accountName(p: PayoutProvider, bank: string, account: string): Promise<string> {
  if (p === "paystack") return (await ps<{ account_name: string }>("GET", `/bank/resolve?account_number=${account}&bank_code=${bank}`)).account_name;
  return (await kora<{ account_name: string }>("POST", "/misc/banks/resolve", { bank, account, currency: "NGN" })).account_name;
}

type W = { ref: string; user_id: string; amount: number; status: string; destination: string | null; method: string };
export type PayoutResult = { ok: true; message: string } | { ok: false; error: string };
const transferRef = (id: string) => `WDR${id}`.slice(0, 50);

/** Send an approved bank withdrawal through Korapay (or Paystack). `by` is the admin (or null for automatic payouts). */
export async function sendPayout(withdrawalId: string, by: string | null, audit?: (action: string, target: string) => ReturnType<typeof op.create> | null): Promise<PayoutResult> {
  const p = payoutProvider();
  if (!p) return { ok: false, error: "No payout provider is connected (Korapay or Paystack)." };
  const name = PAYOUT_NAMES[p];
  return withLock(`wdr:${withdrawalId}`, async (): Promise<PayoutResult> => {
    const w = await get<W>("withdrawals", withdrawalId);
    if (!w) return { ok: false, error: "Withdrawal not found." };
    if (w.status !== "approved") return { ok: false, error: `This withdrawal is ${w.status.replace(/_/g, " ")}, so it can't be sent.` };
    const [bankName, account, givenName] = (w.destination ?? "").split(" · ");
    if (!bankName || !/^\d{10}$/.test(account ?? "") || !givenName) return { ok: false, error: `Only bank withdrawals can be sent through ${name}. Pay this one by hand.` };
    const naira = `₦${(w.amount / 100).toLocaleString("en-US")}`;
    const processing = async (code: string, note: string) => {
      const a = audit?.(`sent withdrawal ${w.ref} · ${naira} through ${name} (${note})`, w.ref);
      await transact([op.update("withdrawals", withdrawalId, { status: "processing", payout_ref: code, paid_by: by }), ...(a ? [a] : [])]);
    };
    try {
      const bank = await findBank(bankName, p);
      if (!bank) return { ok: false, error: `${name} doesn't know the bank "${bankName}". Pay this one by hand.` };
      const onAccount = await accountName(p, bank.code, account!);
      if (!namesAgree(givenName, onAccount)) {
        return { ok: false, error: `The bank says account ${account} belongs to "${onAccount}", not "${givenName}". Check with the member before paying.` };
      }
      if (p === "paystack") {
        const recipient = await ps<{ recipient_code: string }>("POST", "/transferrecipient", { type: "nuban", name: onAccount, account_number: account, bank_code: bank.code, currency: "NGN" });
        const t = await ps<{ status: string; transfer_code: string }>("POST", "/transfer", {
          source: "balance", amount: w.amount, recipient: recipient.recipient_code, reference: transferRef(withdrawalId), reason: `Wealthora Bet withdrawal ${w.ref}`,
        });
        await processing(t.transfer_code || transferRef(withdrawalId), t.status);
        return { ok: true, message: t.status === "success" ? "Sent. Paystack says it's done; it shows as paid once they confirm." : "Sent to Paystack. It shows as paid once they confirm the transfer." };
      }
      const member = await get<{ email: string; name: string }>("users", w.user_id);
      const body = {
        reference: transferRef(withdrawalId),
        destination: {
          type: "bank_account", amount: Number((w.amount / 100).toFixed(2)), currency: "NGN", narration: `Wealthora Bet withdrawal ${w.ref}`.slice(0, 80),
          bank_account: { bank: bank.code, account },
          customer: { name: onAccount, email: member?.email ?? "support@wealthorabet.com" },
        },
        // No notification_url here: Korapay refuses it ("not allowed"); the webhook address is set in Korapay's dashboard.
      };
      try {
        const t = await kora<{ status?: string }>("POST", "/transactions/disburse", body);
        await processing(transferRef(withdrawalId), t.status ?? "processing");
        return { ok: true, message: "Sent to Korapay. It shows as paid once they confirm the transfer." };
      } catch (e) {
        if (!(e instanceof KoraUnknown)) throw e;
        // No clear answer: the payout may have gone. Kept as processing (never sent again); Korapay's webhook finishes it.
        await processing(transferRef(withdrawalId), "no clear answer yet");
        return { ok: true, message: "Sent to Korapay, but they haven't confirmed yet. It finishes by itself when they do: check Korapay's dashboard if it stays processing." };
      }
    } catch (e) {
      console.error(`[payout] ${w.ref} via ${name}:`, e instanceof Error ? e.message : e);
      return { ok: false, error: `${name}: ${e instanceof Error ? e.message : "couldn't send"}. Nothing was paid; try again or pay by hand.` };
    }
  });
}

/**
 * Finish a transfer from the provider's webhook: success marks the withdrawal paid; failed or reversed returns the money to the
 * member's Funding wallet. Idempotent (fixed ids), and only for withdrawals that are processing.
 */
export async function finishPayout(reference: string, event: "transfer.success" | "transfer.failed" | "transfer.reversed", reason?: string, by: PayoutProvider = "paystack"): Promise<void> {
  if (!reference.startsWith("WDR")) return;
  const id = reference.slice(3);
  await withLock(`wdr:${id}`, async () => {
    const w = await get<W>("withdrawals", id);
    if (!w || w.status !== "processing") return;
    const now = nowIso();
    const naira = `₦${(w.amount / 100).toLocaleString("en-US")}`;
    const ops =
      event === "transfer.success"
        ? [
            op.update("withdrawals", id, { status: "paid", paid_at: now }),
            op.create("notifications", newId(), { user_id: w.user_id, title: "Withdrawal paid", body: `${w.ref} (${naira}) has been sent to your bank account.`, read_at: null, created_at: now }),
            op.create("audit_log", `wd${id}pp`, { actor_id: null, actor_label: PAYOUT_NAMES[by], action: `withdrawal ${w.ref} · ${naira} paid (transfer confirmed)`, target: w.ref, reason: null, ip: null, created_at: now }),
          ]
        : [
            op.update("withdrawals", id, { status: "returned", paid_at: now, reason: `Returned: the bank transfer ${event === "transfer.reversed" ? "was reversed" : "failed"}${reason ? ` (${reason})` : ""}` }),
            op.create("ledger_entries", `rl${id}`, {
              user_id: w.user_id, wallet: "funding", amount: w.amount, kind: "withdrawal_release", status: "completed", ref: `RTN-${w.ref.slice(4)}`, description: `Withdrawal returned · ${w.ref}`, provider: by, created_at: now,
            }),
            op.create("notifications", newId(), { user_id: w.user_id, title: "Withdrawal returned to your wallet", body: `The bank transfer for ${w.ref} didn't go through, so ${naira} is back in your Funding wallet. Check your bank details and try again.`, read_at: null, created_at: now }),
          ];
    try {
      await transact(ops);
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  });
}
