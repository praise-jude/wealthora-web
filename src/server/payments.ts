import "server-only";
import { rewardReferrerIfEligible } from "./referrals";
import { formatMoney } from "@/lib/format";
import { first, isConflict, newId, nowIso, op, Q, transact, withLock } from "./appwrite";
import { auditOp } from "./audit";
import { GATEWAY_NAMES, verifyPayment, type Gateway } from "./gateways";
import { grantDepositBonuses, grantWelcomeFreeBet } from "./promos";
import { getSettings } from "./settings";

const K = 100;

export type SettleOutcome = "credited" | "already_credited" | "not_successful" | "unknown_reference" | "mismatch";

type CardRow = { user_id: string; reference: string; amount: number; status: string; provider?: string | null; currency?: string | null; local_amount?: number | null };

/**
 * Credit an online payment (Paystack, Flutterwave, Korapay or Monnify), at most once. Called by BOTH the webhook and the page the member returns to, so whichever
 * arrives first wins and the other is a harmless no-op:
 *  1. The amount we credit is the amount WE recorded when the payment was started, never one sent by a browser.
 *  2. We ask the provider directly that the payment succeeded and the amount/currency match.
 *  3. Credit + notification + audit are one atomic transaction with deterministic ids (cannot double-credit).
 */
export async function settleCardPayment(reference: string): Promise<SettleOutcome> {
  const row = await first<CardRow>("card_payments", [Q.equal("reference", reference)]);
  if (!row) return "unknown_reference";
  return withLock(`cpay:${row.$id}`, async (): Promise<SettleOutcome> => {
    const fresh = await first<CardRow>("card_payments", [Q.equal("reference", reference)]);
    if (!fresh) return "unknown_reference";
    if (fresh.status === "success") return "already_credited";

    const gw = (fresh.provider ?? "paystack") as Gateway;
    const name = GATEWAY_NAMES[gw] ?? gw;
    const v = await verifyPayment(gw, reference);
    if (!v.ok) return "not_successful";
    // Cedi / shilling payments are checked in the money the member paid; the naira credit was fixed when they started (amount).
    const payCurrency = fresh.currency ?? "NGN";
    const payAmount = payCurrency === "NGN" ? fresh.amount : (fresh.local_amount ?? -1);
    if (v.currency !== payCurrency || v.amountMinor !== payAmount) {
      console.error(`[${gw}] amount/currency mismatch for ${reference}: recorded ${payAmount} ${payCurrency}, provider ${v.amountMinor} ${v.currency}`);
      return "mismatch";
    }

    const now = nowIso();
    const id = fresh.$id;
    const ref = `PAY-${id.slice(0, 6).toUpperCase()}`;
    const amount = formatMoney(fresh.amount / K);
    try {
      await transact([
        op.update("card_payments", id, { status: "success", channel: v.channel ?? null, credited_at: now }),
        // Deterministic id: this payment can only ever be credited once.
        op.create("ledger_entries", `cp${id}`, {
          user_id: fresh.user_id, wallet: "funding", amount: fresh.amount, kind: "deposit", status: "completed", ref,
          description: `Online payment · ${name}${v.channel ? ` (${v.channel})` : ""}`, provider: gw, created_at: now,
        }),
        op.create("notifications", newId(), { user_id: fresh.user_id, title: "Payment received", body: `${amount} was added to your Funding wallet.`, read_at: null, created_at: now }),
        auditOp({ actor: null, action: `credited ${amount} online payment ${reference} (${name} confirmed)`, target: reference }, `cp${id}a`),
      ]);
    } catch (e) {
      if (isConflict(e)) return "already_credited";
      throw e;
    }
    await rewardReferrerIfEligible(fresh.user_id);
    const cfg = await getSettings().catch(() => null);
    if (cfg) await grantWelcomeFreeBet(fresh.user_id, { amount: cfg.welcomeFreeBet * K, minOdds: cfg.freeBetMinOdds, days: cfg.freeBetDays, minDeposit: cfg.cardMin * K });
    await grantDepositBonuses(fresh.user_id);
    return "credited";
  });
}
