"use server";

import { revalidatePath } from "next/cache";
import { assetLabel, cryptoAssets, normalizeTxHash } from "@/lib/crypto";
import { formatMoney } from "@/lib/format";
import type { DepositStatus } from "@/lib/types";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { SECOND_APPROVER_THRESHOLD } from "@/server/queries/admin";
import { kycOf } from "@/server/queries/dashboard";
import { countOpenDeposits } from "@/server/queries/deposits";

const K = 100;
const MAX_OPEN_PER_USER = 5;

export type DepositClaimState = { error?: string; success?: string } | undefined;

/**
 * Customer says "I sent X to your wallet, here is the transaction hash". Nothing is credited here: an admin must
 * verify the transaction on a block explorer first. A transaction hash can only ever be submitted once.
 */
export async function submitCryptoDeposit(_prev: DepositClaimState, form: FormData): Promise<DepositClaimState> {
  const user = await requireUser();
  const assetId = String(form.get("asset") ?? "");
  const amount = String(form.get("amount") ?? "").trim().replace(/,/g, "");
  const fromAddress = String(form.get("fromAddress") ?? "").trim();
  const txRaw = String(form.get("txHash") ?? "");

  if (!cryptoAssets().some((a) => a.id === assetId)) return { error: "Choose a coin to deposit." };
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(amount) || Number(amount) <= 0) return { error: "Enter the amount you sent, for example 0.015." };
  if (fromAddress.length < 20 || fromAddress.length > 100 || /\s/.test(fromAddress)) return { error: "Enter the wallet address you sent FROM." };
  const txHash = normalizeTxHash(txRaw);
  if (!txHash) return { error: "That doesn't look like a transaction hash. Copy it from your wallet or the block explorer." };

  const ip = await clientIp();
  return withLock(`cdsub:${user.id}`, async (): Promise<DepositClaimState> => {
    if ((await countOpenDeposits(user.id)) >= MAX_OPEN_PER_USER) return { error: `You already have ${MAX_OPEN_PER_USER} deposits waiting for review. Please wait for them to be processed.` };
    const id = newId();
    try {
      await transact([
        op.create("crypto_deposits", id, {
          user_id: user.id, asset: assetId, amount_text: amount, from_address: fromAddress, tx_hash: txHash, status: "pending_review",
          created_at: nowIso(),
        }),
        auditOp({ actor: user, action: `submitted ${amount} ${assetLabel(assetId)} deposit for review`, target: id, ip }),
      ]);
    } catch (e) {
      // The unique index on tx_hash makes a second submission of the same transaction fail.
      if (isConflict(e)) return { error: "That transaction has already been submitted. Each transaction can only be claimed once." };
      console.error(e);
      return { error: "Couldn't save your deposit. Please try again." };
    }
    return { success: "Received. Our team will verify the transaction on the blockchain and credit your Funding wallet, usually within a few hours." };
  });
}

export type DepositDecision = { ok: true; status: DepositStatus; message: string } | { ok: false; error: string };

type DRow = {
  user_id: string;
  asset: string;
  amount_text: string;
  tx_hash: string;
  status: DepositStatus;
  credit_amount: number | null;
  first_approver_id: string | null;
};

/**
 * Admin verifies the transaction on the block explorer, then credits (with the NGN amount) or rejects, with a reason.
 * - Only KYC-verified customers can be credited.
 * - Credits above the threshold need two different admins who agree on the amount.
 * - Credit, notification and audit entry are ONE atomic transaction; the ledger row and audit row use deterministic ids,
 *   so a deposit can never be credited twice.
 */
export async function decideCryptoDeposit(form: FormData): Promise<DepositDecision> {
  const admin = await requireAdmin("deposits.review");
  const id = String(form.get("id") ?? "");
  const decision = form.get("decision");
  const reason = String(form.get("reason") ?? "").trim();
  const creditNgn = Math.round(Number(String(form.get("credit") ?? "").replace(/[,₦\s]/g, "")) * K) / K;
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || (decision !== "approve" && decision !== "reject")) return { ok: false, error: "Invalid request." };
  if (reason.length < 5) return { ok: false, error: "Give a reason of at least 5 characters (for example the explorer confirmation). It is stored in the audit log." };
  if (reason.length > 500) return { ok: false, error: "Reason is too long (500 characters max)." };
  const ip = await clientIp();

  return withLock(`cdep:${id}`, async (): Promise<DepositDecision> => {
    const d = await get<DRow>("crypto_deposits", id);
    if (!d) return { ok: false, error: "Deposit not found." };
    if (d.status !== "pending_review" && d.status !== "awaiting_second_approval") return { ok: false, error: `This deposit was already ${d.status.replace("_", " ")}.` };
    if (d.user_id === admin.id) return { ok: false, error: "You can't review your own deposit." };

    const label = assetLabel(d.asset);
    const now = nowIso();
    const notify = (title: string, body: string): Op => op.create("notifications", newId(), { user_id: d.user_id, title, body, read_at: null, created_at: now });
    let ops: Op[];
    let result: DepositDecision;

    if (decision === "reject") {
      ops = [
        op.update("crypto_deposits", id, { status: "rejected", decided_by: admin.id, decided_at: now, reason }),
        notify("Crypto deposit not credited", `Your ${d.amount_text} ${label} deposit could not be credited. Reason: ${reason}. Contact support with your transaction hash if you believe this is a mistake.`),
        auditOp({ actor: admin, action: `rejected ${d.amount_text} ${label} deposit (tx ${d.tx_hash.slice(0, 12)}…)`, target: id, reason, ip }, `cd${id}s9`),
      ];
      result = { ok: true, status: "rejected", message: "Rejected" };
    } else {
      if (!Number.isFinite(creditNgn) || creditNgn <= 0 || creditNgn > 5_000_000_000) return { ok: false, error: "Enter the amount in naira to credit (the value of the coins at today's rate)." };
      if ((await kycOf(d.user_id)).status !== "verified") return { ok: false, error: "This customer isn't KYC-verified yet. Verify their identity first, or reject with a reason." };
      const kobo = Math.round(creditNgn * K);
      const needsTwo = creditNgn > SECOND_APPROVER_THRESHOLD;
      const amount = formatMoney(creditNgn);

      if (needsTwo && d.status === "pending_review") {
        ops = [
          op.update("crypto_deposits", id, { status: "awaiting_second_approval", first_approver_id: admin.id, first_approved_at: now, credit_amount: kobo }),
          auditOp({ actor: admin, action: `gave first approval to credit ${amount} for ${d.amount_text} ${label} deposit (second approver required)`, target: id, reason, ip }, `cd${id}s1`),
        ];
        result = { ok: true, status: "awaiting_second_approval", message: "1st approval" };
      } else {
        if (needsTwo && d.first_approver_id === admin.id) return { ok: false, error: "A different admin must give the second approval." };
        if (needsTwo && d.credit_amount !== kobo) return { ok: false, error: `The credit must match the first approver's amount: ${formatMoney((d.credit_amount ?? 0) / K)}.` };
        ops = [
          op.update("crypto_deposits", id, { status: "credited", credit_amount: kobo, decided_by: admin.id, decided_at: now, reason, ledger_ref: `CRY-${id.slice(0, 6).toUpperCase()}` }),
          // Deterministic id: this deposit can only ever be credited once.
          op.create("ledger_entries", `cd${id}`, {
            user_id: d.user_id, wallet: "funding", amount: kobo, kind: "crypto_deposit", status: "completed", ref: `CRY-${id.slice(0, 6).toUpperCase()}`,
            description: `${label} deposit`, provider: "crypto", created_at: now,
          }),
          notify("Crypto deposit credited", `${amount} was added to your Funding wallet for your ${d.amount_text} ${label} deposit.`),
          auditOp({ actor: admin, action: `credited ${amount} for ${d.amount_text} ${label} deposit${needsTwo ? " (second approval)" : ""}`, target: id, reason, ip }, `cd${id}s9`),
        ];
        result = { ok: true, status: "credited", message: "Credited" };
      }
    }

    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This deposit was just decided by someone else. Refresh to see the latest." };
      console.error(e);
      return { ok: false, error: "Couldn't save the decision. Nothing was changed. Please try again." };
    }
    revalidatePath("/admin", "layout");
    revalidatePath("/dashboard", "layout");
    return result;
  });
}

