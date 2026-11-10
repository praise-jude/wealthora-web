"use server";

import { turnoverBlock } from "@/server/turnover";
import { randomBytes } from "node:crypto";
import { PAYOUT_NAMES, payoutProvider, sendPayout } from "@/server/payouts";
import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import type { Risk, WithdrawalStatus } from "@/lib/types";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, isRateLimited, recordLoginAttempt, requireAdmin, requireUser } from "@/server/auth";
import { emailCheckPending } from "@/server/emailverify";
import { getSettings } from "@/server/settings";
import { fundingBalance, kycOf } from "@/server/queries/dashboard";
import { checkSecondFactor } from "@/server/twostep";
import { sweepSavings } from "@/server/savings";
import { localMoney, toKobo } from "@/server/localmoney";
import { momoNumber } from "@/lib/regions";

const K = 100;

export type DecisionResult = { ok: true; status: WithdrawalStatus; message: string } | { ok: false; error: string };

type WRow = { ref: string; user_id: string; amount: number; status: WithdrawalStatus; first_approver_id: string | null };

/**
 * Approve or reject a withdrawal. Requires withdrawals.review, a written reason, and writes the audit log.
 * Amounts above the threshold need two approvals from two different admins.
 *
 * All changes (status, held-funds release, notification, audit entry) are ONE Appwrite transaction. The audit row
 * has a deterministic id per (withdrawal, stage), so a double-click or two admins deciding at once can't both win:
 * the second commit conflicts and rolls back entirely.
 */
export async function decideWithdrawal(form: FormData): Promise<DecisionResult> {
  const admin = await requireAdmin("withdrawals.review");
  const id = String(form.get("id") ?? "");
  const decision = form.get("decision");
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || (decision !== "approve" && decision !== "reject")) return { ok: false, error: "Invalid request." };
  if (reason.length < 5) return { ok: false, error: "Give a reason of at least 5 characters. It is stored in the audit log." };
  if (reason.length > 500) return { ok: false, error: "Reason is too long (500 characters max)." };
  const ip = await clientIp();

  const decided = await withLock(`wdr:${id}`, async (): Promise<DecisionResult> => {
    const w = await get<WRow>("withdrawals", id);
    if (!w) return { ok: false, error: "Withdrawal not found." };
    if (w.status !== "pending_review" && w.status !== "awaiting_second_approval") return { ok: false, error: `This withdrawal was already ${w.status.replace("_", " ")}.` };
    if (w.user_id === admin.id) return { ok: false, error: "You can't review your own withdrawal." };

    const amount = formatMoney(w.amount / K);
    const now = nowIso();
    const notify = (title: string, body: string): Op => op.create("notifications", newId(), { user_id: w.user_id, title, body, read_at: null, created_at: now });
    let ops: Op[];
    let result: DecisionResult;

    if (decision === "reject") {
      ops = [
        op.update("withdrawals", id, { status: "rejected", decided_by: admin.id, decided_at: now, reason }),
        // Return the held funds. Deterministic id: a withdrawal can only ever be released once.
        op.create("ledger_entries", `rel${id}`, {
          user_id: w.user_id, wallet: "funding", amount: w.amount, kind: "withdrawal_release", status: "completed",
          ref: `REL-${w.ref.slice(4)}`, description: `Withdrawal returned · ${w.ref}`, provider: null, created_at: now,
        }),
        notify("Withdrawal not approved", `${w.ref} (${amount}) was returned to your Funding wallet. Reason: ${reason}`),
        auditOp({ actor: admin, action: `rejected withdrawal ${w.ref} · ${amount}`, target: w.ref, reason, ip }, `wd${id}s9`),
      ];
      result = { ok: true, status: "rejected", message: "Rejected" };
    } else {
      const needsTwo = w.amount / K > (await getSettings()).withdrawalThreshold;
      if (needsTwo && w.status === "pending_review") {
        ops = [
          op.update("withdrawals", id, { status: "awaiting_second_approval", first_approver_id: admin.id, first_approved_at: now }),
          auditOp({ actor: admin, action: `gave first approval for withdrawal ${w.ref} · ${amount} (second approver required)`, target: w.ref, reason, ip }, `wd${id}s1`),
        ];
        result = { ok: true, status: "awaiting_second_approval", message: "1st approval" };
      } else {
        if (needsTwo && w.first_approver_id === admin.id) return { ok: false, error: "A different admin must give the second approval." };
        ops = [
          op.update("withdrawals", id, { status: "approved", decided_by: admin.id, decided_at: now, reason }),
          notify("Withdrawal approved", `${w.ref} (${amount}) has been approved for payout.`),
          auditOp({ actor: admin, action: `approved withdrawal ${w.ref} · ${amount}${needsTwo ? " (second approval)" : ""}`, target: w.ref, reason, ip }, `wd${id}s9`),
        ];
        result = { ok: true, status: "approved", message: "Approved" };
      }
    }

    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This withdrawal was just decided by someone else. Refresh to see the latest." };
      console.error(e);
      return { ok: false, error: "Couldn't save the decision. Nothing was changed. Please try again." };
    }
    revalidatePath("/admin", "layout");
    return result;
  });
  // Instant payouts: a fully approved bank withdrawal up to the limit goes straight out through Korapay (or Paystack).
  if (decided.ok && decided.status === "approved") {
    const cfg = await getSettings();
    const w = await get<{ amount: number }>("withdrawals", id);
    if (cfg.instantPayouts && w && w.amount <= cfg.instantPayoutMax * K) {
      const sent = await sendPayout(id, null, (action, target) => auditOp({ actor: null, action: `instant payout: ${action}`, target }));
      return { ...decided, message: sent.ok ? `Approved and sent through ${PAYOUT_NAMES[payoutProvider() ?? "korapay"]}` : `Approved. Instant payout didn't go: ${sent.error}` };
    }
  }
  return decided;
}

/** Send an approved bank withdrawal through Korapay or Paystack (Pay now). */
export async function sendPayoutAction(id: string): Promise<SettleResult> {
  const admin = await requireAdmin("withdrawals.review");
  if (!/^[a-zA-Z0-9]{1,36}$/.test(String(id))) return { ok: false, error: "Invalid request." };
  const w = await get<{ user_id: string }>("withdrawals", id);
  if (w?.user_id === admin.id) return { ok: false, error: "You can't pay out your own withdrawal." };
  const ip = await clientIp();
  const r = await sendPayout(id, admin.id, (action, target) => auditOp({ actor: admin, action, target, ip }));
  revalidatePath("/admin", "layout");
  return r.ok ? { ok: true, status: "processing", message: r.message } : { ok: false, error: r.error };
}

export type WithdrawRequestState = { error?: string; success?: string } | undefined;


/** User requests a withdrawal from the Funding wallet. Funds are held until an admin decides. */
export async function requestWithdrawal(_prev: WithdrawRequestState, form: FormData): Promise<WithdrawRequestState> {
  const user = await requireUser();
  // Win & Save puts its share of new winnings aside before anything can be withdrawn.
  await sweepSavings(user.id).catch(() => 0);
  const method = String(form.get("method") ?? "");
  const typedAmount = Math.round(Number(String(form.get("amount") ?? "").replace(/[,₦\s]/g, "")) * K) / K;
  // Ghana / Kenya members (once open) withdraw to mobile money: the amount is typed in their money and taken in naira at the admin rate.
  const local = method === "Mobile money" ? await localMoney(user.id) : null;
  if (method === "Mobile money" && !local) return { error: "Mobile money withdrawals aren't available for your account." };
  const localMinor = local ? Math.round(typedAmount * K) : 0;
  const amount = local ? toKobo(localMinor, local.fx) / K : typedAmount;
  const network = String(form.get("network") ?? "");
  const destination = String(form.get("destination") ?? "").replace(/\s/g, "");
  const bankName = String(form.get("bankName") ?? "").trim().replace(/\s+/g, " ");
  const accountName = String(form.get("accountName") ?? "").trim().replace(/\s+/g, " ");
  const methods = ["Bank transfer", "USDT · TRC-20", "Mobile money"];

  if (await emailCheckPending(user.id)) return { error: "Confirm your email first: open the link we emailed you (or press “Send the link again” at the top of the page)." };
  const kyc = await kycOf(user.id);
  if (kyc.status !== "verified") return { error: "Withdrawals unlock once your KYC is verified." };
  const minWd = (await getSettings()).minWithdrawal;
  if (!Number.isFinite(amount) || amount < minWd) return { error: `The minimum withdrawal is ${formatMoney(minWd)}.` };
  const notPlayed = await turnoverBlock(user.id, (await getSettings()).withdrawTurnoverPct);
  if (notPlayed) return { error: notPlayed };
  if (!methods.includes(method)) return { error: "Choose a payout method." };
  if (method === "Bank transfer") {
    if (bankName.length < 2 || bankName.length > 100) return { error: "Enter the name of your bank." };
    if (!/^\d{10}$/.test(destination)) return { error: "Enter your 10-digit account number." };
    if (accountName.length < 2 || accountName.length > 150) return { error: "Enter the account name exactly as your bank shows it." };
  } else if (local) {
    if (!local.momo.includes(network)) return { error: "Choose your mobile money network." };
    if (!momoNumber(local.code, destination)) return { error: `Enter your ${local.name} mobile money number, for example ${local.code === "KE" ? "0712 345 678" : "024 123 4567"}.` };
    if (accountName.length < 2 || accountName.length > 150) return { error: "Enter the name the mobile money account is registered in." };
  } else if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(destination)) {
    return { error: "Enter a valid TRON (TRC-20) wallet address. It starts with T and has 34 characters." };
  }
  // Mobile money: the admin sees exactly what to send, in the member's money.
  const fullDestination =
    method === "Bank transfer" ? `${bankName} · ${destination} · ${accountName}`
    : local ? `${network} · ${momoNumber(local.code, destination)} · ${accountName} · send ${local.symbol}${(localMinor / K).toFixed(2)} (₦${local.fx} per 100 ${local.currency})`
    : `TRC-20 · ${destination}`;
  const ip = await clientIp();
  // An account with two-step login needs a fresh code for every withdrawal, so a stolen session alone can't take money out.
  if (user.twoStep) {
    if (await isRateLimited(user.email, ip)) return { error: "Too many wrong codes. Please wait 15 minutes and try again." };
    const ok = await checkSecondFactor(user.id, String(form.get("code") ?? ""));
    await recordLoginAttempt(user.email, ip, ok);
    if (!ok) return { error: "Enter the newest 6-digit code from your authenticator app to confirm this withdrawal." };
  }

  // Serialise per user so two simultaneous requests can't both spend the same balance.
  return withLock(`funding:${user.id}`, async (): Promise<WithdrawRequestState> => {
    try {
      if ((await fundingBalance(user.id)) < Math.round(amount * K)) return { error: "That's more than your available Funding wallet balance." };
      const code = randomBytes(3).toString("hex").toUpperCase();
      const ref = `WDR-${code}`;
      const risk: Risk = kyc.level < 2 && amount > 500_000 ? "High" : amount > (await getSettings()).withdrawalThreshold ? "Medium" : "Low";
      const label = method === "Bank transfer" ? `Bank · ****${destination.slice(-4)}` : local ? `${network} · ****${destination.slice(-4)}` : `${method} · ${destination.slice(0, 4)}…${destination.slice(-4)}`;
      const now = nowIso();
      const wid = newId();
      await transact([
        op.create("ledger_entries", newId(), {
          user_id: user.id, wallet: "funding", amount: -Math.round(amount * K), kind: "withdrawal_hold", status: "completed",
          ref: `WHL-${code}`, description: `Withdrawal hold · ${ref}`, provider: null, created_at: now,
        }),
        op.create("withdrawals", wid, { ref, user_id: user.id, amount: Math.round(amount * K), method: label, destination: fullDestination, risk, status: "pending_review", created_at: now }),
        auditOp({ actor: user, action: `requested withdrawal ${ref} · ${formatMoney(amount)}`, target: ref, ip }),
      ]);
      return { success: `Withdrawal ${ref} submitted for review. The funds are held until it's approved.` };
    } catch (e) {
      if (isConflict(e)) return { error: "Couldn't submit your withdrawal. Please try again." };
      console.error(e);
      return { error: "Couldn't submit your withdrawal. Nothing was deducted. Please try again." };
    }
  });
}

export type SettleResult = { ok: true; status: WithdrawalStatus; message: string } | { ok: false; error: string };

/**
 * Last step of a withdrawal: after an admin approves it, the company sends the money (bank transfer / USDT) and records it here.
 *  - "paid": needs the payout reference (bank transfer ref or transaction hash). Member is notified.
 *  - "return": the payout couldn't be made; held funds go back to the member's Funding wallet, with a reason.
 * Atomic and idempotent (deterministic ids), audited.
 */
export async function settleWithdrawal(form: FormData): Promise<SettleResult> {
  const admin = await requireAdmin("withdrawals.review");
  const id = String(form.get("id") ?? "");
  const outcome = form.get("outcome");
  const reference = String(form.get("reference") ?? "").trim();
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || (outcome !== "paid" && outcome !== "return")) return { ok: false, error: "Invalid request." };
  if (outcome === "paid" && (reference.length < 4 || reference.length > 100)) return { ok: false, error: "Enter the payout reference (bank transfer reference or transaction hash)." };
  if (outcome === "return" && (reason.length < 5 || reason.length > 500)) return { ok: false, error: "Give a reason of 5–500 characters. The member sees it." };
  const ip = await clientIp();

  return withLock(`wdr:${id}`, async (): Promise<SettleResult> => {
    const w = await get<WRow & { reason: string | null }>("withdrawals", id);
    if (!w) return { ok: false, error: "Withdrawal not found." };
    if (w.status !== "approved") return { ok: false, error: `This withdrawal is ${w.status.replace("_", " ")}, so it can't be settled.` };
    if (w.user_id === admin.id) return { ok: false, error: "You can't settle your own withdrawal." };
    const amount = formatMoney(w.amount / K);
    const now = nowIso();
    const notify = (title: string, body: string): Op => op.create("notifications", newId(), { user_id: w.user_id, title, body, read_at: null, created_at: now });
    let ops: Op[];
    let result: SettleResult;
    if (outcome === "paid") {
      ops = [
        op.update("withdrawals", id, { status: "paid", payout_ref: reference, paid_at: now, paid_by: admin.id }),
        notify("Withdrawal paid", `${w.ref} (${amount}) has been sent. Payout reference: ${reference}. Bank transfers can take a little while to show in your account.`),
        auditOp({ actor: admin, action: `marked withdrawal ${w.ref} · ${amount} as paid (ref ${reference})`, target: w.ref, ip }, `wd${id}p`),
      ];
      result = { ok: true, status: "paid", message: "Paid" };
    } else {
      ops = [
        op.update("withdrawals", id, { status: "returned", paid_by: admin.id, paid_at: now, reason: `Returned: ${reason}` }),
        op.create("ledger_entries", `rl${id}`, {
          user_id: w.user_id, wallet: "funding", amount: w.amount, kind: "withdrawal_release", status: "completed",
          ref: `RTN-${w.ref.slice(4)}`, description: `Withdrawal returned · ${w.ref}`, provider: null, created_at: now,
        }),
        notify("Withdrawal returned to your wallet", `We couldn't complete payout ${w.ref}. ${amount} is back in your Funding wallet. Reason: ${reason}`),
        auditOp({ actor: admin, action: `returned withdrawal ${w.ref} · ${amount} to the member's wallet (payout failed)`, target: w.ref, reason, ip }, `wd${id}r`),
      ];
      result = { ok: true, status: "returned", message: "Returned" };
    }
    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This withdrawal was just settled by someone else. Refresh to see the latest." };
      console.error(e);
      return { ok: false, error: "Couldn't save. Nothing was changed. Please try again." };
    }
    revalidatePath("/admin", "layout");
    return result;
  });
}
