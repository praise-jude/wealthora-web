/**
 * Instant withdrawals through Paystack Transfers. An approved bank withdrawal is paid out by Paystack: the account number is first
 * checked against the account name the member gave (a mismatch is refused), then a transfer is sent and the withdrawal shows as
 * processing. Paystack's transfer.success / transfer.failed / transfer.reversed webhooks finish it: paid, or the money goes back
 * to the member's Funding wallet. Transfer references are fixed per withdrawal, so a withdrawal can never be sent twice.
 *
 * Needs PAYSTACK_SECRET_KEY, transfers enabled on the Paystack account, and "OTP for transfers" switched off there.
 */
import { get, isConflict, newId, nowIso, op, transact, withLock } from "./appwrite.ts";
const paystackEnabled = () => Boolean(process.env.PAYSTACK_SECRET_KEY);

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

type Bank = { name: string; code: string; slug?: string };
let banks: { at: number; list: Bank[] } | null = null;
async function bankList(): Promise<Bank[]> {
  if (banks && Date.now() - banks.at < 24 * 3_600_000) return banks.list;
  const list = await ps<Bank[]>("GET", "/bank?country=nigeria&perPage=200");
  banks = { at: Date.now(), list };
  return list;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1 && !["bank", "plc", "limited", "ltd", "nigeria", "of", "the"].includes(w));
/** Find the Paystack bank for the name a member typed ("GTBank", "Access", "first bank"…). */
export async function findBank(typed: string): Promise<Bank | null> {
  const list = await bankList();
  const t = typed.trim().toLowerCase();
  const alias: Record<string, string> = { gtb: "guaranty trust", gtbank: "guaranty trust", uba: "united bank for africa", fcmb: "first city monumental", fbn: "first bank" };
  const want = words(alias[t.replace(/\s/g, "")] ?? t);
  return list.find((b) => b.name.toLowerCase() === t) ?? list.find((b) => want.length > 0 && want.every((w) => words(b.name).includes(w))) ?? null;
}

/** Same person? Every word of the shorter name must appear in the other (order and middle names don't matter). */
export function namesAgree(given: string, onAccount: string): boolean {
  const a = words(given), b = words(onAccount);
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 2 && short.every((w) => long.includes(w));
}

type W = { ref: string; user_id: string; amount: number; status: string; destination: string | null; method: string };
export type PayoutResult = { ok: true; message: string } | { ok: false; error: string };
const transferRef = (id: string) => `WDR${id}`.slice(0, 50);

/** Send an approved bank withdrawal through Paystack. `by` is the admin (or null for automatic payouts). */
export async function sendPayout(withdrawalId: string, by: string | null, audit?: (action: string, target: string) => ReturnType<typeof op.create> | null): Promise<PayoutResult> {
  if (!paystackEnabled()) return { ok: false, error: "Paystack isn't connected." };
  return withLock(`wdr:${withdrawalId}`, async (): Promise<PayoutResult> => {
    const w = await get<W>("withdrawals", withdrawalId);
    if (!w) return { ok: false, error: "Withdrawal not found." };
    if (w.status !== "approved") return { ok: false, error: `This withdrawal is ${w.status.replace(/_/g, " ")}, so it can't be sent.` };
    const [bankName, account, accountName] = (w.destination ?? "").split(" · ");
    if (!bankName || !/^\d{10}$/.test(account ?? "") || !accountName) return { ok: false, error: "Only bank withdrawals can be sent through Paystack. Pay this one by hand." };
    try {
      const bank = await findBank(bankName);
      if (!bank) return { ok: false, error: `Paystack doesn't know the bank "${bankName}". Pay this one by hand.` };
      const resolved = await ps<{ account_name: string }>("GET", `/bank/resolve?account_number=${account}&bank_code=${bank.code}`);
      if (!namesAgree(accountName, resolved.account_name)) {
        return { ok: false, error: `The bank says account ${account} belongs to "${resolved.account_name}", not "${accountName}". Check with the member before paying.` };
      }
      const recipient = await ps<{ recipient_code: string }>("POST", "/transferrecipient", { type: "nuban", name: resolved.account_name, account_number: account, bank_code: bank.code, currency: "NGN" });
      const t = await ps<{ status: string; transfer_code: string }>("POST", "/transfer", {
        source: "balance", amount: w.amount, recipient: recipient.recipient_code, reference: transferRef(withdrawalId), reason: `Wealthora Bet withdrawal ${w.ref}`,
      });
      const a = audit?.(`sent withdrawal ${w.ref} · ₦${(w.amount / 100).toLocaleString("en-US")} through Paystack (${t.status})`, w.ref);
      await transact([op.update("withdrawals", withdrawalId, { status: "processing", payout_ref: t.transfer_code || transferRef(withdrawalId), paid_by: by }), ...(a ? [a] : [])]);
      return { ok: true, message: t.status === "success" ? "Sent. Paystack says it's done; it shows as paid once they confirm." : "Sent to Paystack. It shows as paid once they confirm the transfer." };
    } catch (e) {
      return { ok: false, error: `Paystack: ${e instanceof Error ? e.message : "couldn't send"}. Nothing was paid; try again or pay by hand.` };
    }
  });
}

/**
 * Finish a Paystack transfer from its webhook: success marks the withdrawal paid; failed or reversed returns the money to the
 * member's Funding wallet. Idempotent (fixed ids), and only for withdrawals that are processing.
 */
export async function finishPayout(reference: string, event: "transfer.success" | "transfer.failed" | "transfer.reversed", reason?: string): Promise<void> {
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
            op.create("audit_log", `wd${id}pp`, { actor_id: null, actor_label: "Paystack", action: `withdrawal ${w.ref} · ${naira} paid (transfer confirmed)`, target: w.ref, reason: null, ip: null, created_at: now }),
          ]
        : [
            op.update("withdrawals", id, { status: "returned", paid_at: now, reason: `Returned: the bank transfer ${event === "transfer.reversed" ? "was reversed" : "failed"}${reason ? ` (${reason})` : ""}` }),
            op.create("ledger_entries", `rl${id}`, {
              user_id: w.user_id, wallet: "funding", amount: w.amount, kind: "withdrawal_release", status: "completed", ref: `RTN-${w.ref.slice(4)}`, description: `Withdrawal returned · ${w.ref}`, provider: "paystack", created_at: now,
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
