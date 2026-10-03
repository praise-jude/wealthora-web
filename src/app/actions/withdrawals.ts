"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import type { Risk, WithdrawalStatus } from "@/lib/types";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";
import { fundingBalance, kycOf } from "@/server/queries/dashboard";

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

  return withLock(`wdr:${id}`, async (): Promise<DecisionResult> => {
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
      const needsTwo = w.amount / K > SECOND_APPROVER_THRESHOLD;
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
}

export type WithdrawRequestState = { error?: string; success?: string } | undefined;

const MIN_WITHDRAWAL = Number(process.env.MIN_WITHDRAWAL_NGN ?? 1000);

/** User requests a withdrawal from the Funding wallet. Funds are held until an admin decides. */
export async function requestWithdrawal(_prev: WithdrawRequestState, form: FormData): Promise<WithdrawRequestState> {
  const user = await requireUser();
  const amount = Math.round(Number(String(form.get("amount") ?? "").replace(/[,₦\s]/g, "")) * K) / K;
  const method = String(form.get("method") ?? "");
  const destination = String(form.get("destination") ?? "").trim();
  const methods = ["Bank transfer", "USDT · TRC-20"];

  const kyc = await kycOf(user.id);
  if (kyc.status !== "verified") return { error: "Withdrawals unlock once your KYC is verified." };
  if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL) return { error: `The minimum withdrawal is ${formatMoney(MIN_WITHDRAWAL)}.` };
  if (!methods.includes(method)) return { error: "Choose a payout method." };
  if (destination.length < 6 || destination.length > 80) return { error: "Enter the account number or wallet address." };
  const ip = await clientIp();

  // Serialise per user so two simultaneous requests can't both spend the same balance.
  return withLock(`funding:${user.id}`, async (): Promise<WithdrawRequestState> => {
    try {
      if ((await fundingBalance(user.id)) < Math.round(amount * K)) return { error: "That's more than your available Funding wallet balance." };
      const code = randomBytes(3).toString("hex").toUpperCase();
      const ref = `WDR-${code}`;
      const risk: Risk = kyc.level < 2 && amount > 500_000 ? "High" : amount > SECOND_APPROVER_THRESHOLD ? "Medium" : "Low";
      const label = method === "Bank transfer" ? `Bank · ****${destination.slice(-4)}` : `${method} · ${destination.slice(0, 4)}…${destination.slice(-4)}`;
      const now = nowIso();
      const wid = newId();
      await transact([
        op.create("ledger_entries", newId(), {
          user_id: user.id, wallet: "funding", amount: -Math.round(amount * K), kind: "withdrawal_hold", status: "completed",
          ref: `WHL-${code}`, description: `Withdrawal hold · ${ref}`, provider: null, created_at: now,
        }),
        op.create("withdrawals", wid, { ref, user_id: user.id, amount: Math.round(amount * K), method: label, risk, status: "pending_review", created_at: now }),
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
