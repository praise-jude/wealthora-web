"use server";

import { revalidatePath } from "next/cache";
import { rewardReferrerIfEligible } from "@/server/referrals";
import QRCode from "qrcode";
import { assetLabel, isAssetId, normalizeTxHash, validAddress } from "@/lib/crypto";
import { formatMoney } from "@/lib/format";
import type { DepositStatus, MyCryptoWallet } from "@/lib/types";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, findUserByEmail, requireAdmin, requireUser } from "@/server/auth";
import { cryptoPairingId, getOrAssignWallet, type WalletRow } from "@/server/queries/cryptoWallets";
import { getSettings } from "@/server/settings";
import { kycOf } from "@/server/queries/dashboard";
import { countOpenDeposits } from "@/server/queries/deposits";
import { grantDepositBonuses, grantWelcomeFreeBet } from "@/server/promos";
import { rgDepositBlock } from "@/server/rg";

const K = 100;

const qrCache = new Map<string, string>();

/** The wallet this member should pay into for a coin (pairs them on first use), with a QR code. */
export async function getMyCryptoWallet(asset: string): Promise<MyCryptoWallet | null> {
  const user = await requireUser();
  if (!isAssetId(asset)) return null;
  const w = await getOrAssignWallet(user, asset);
  if (!w) return null;
  let qr = qrCache.get(w.address);
  if (!qr) {
    qr = await QRCode.toDataURL(w.address, { margin: 1, width: 336, errorCorrectionLevel: "M" });
    qrCache.set(w.address, qr);
  }
  return { walletId: w.id, address: w.address, qr };
}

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

  if (!isAssetId(assetId)) return { error: "Choose a coin to deposit." };
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(amount) || Number(amount) <= 0) return { error: "Enter the amount you sent, for example 0.015." };
  if (fromAddress.length < 20 || fromAddress.length > 100 || /\s/.test(fromAddress)) return { error: "Enter the wallet address you sent FROM." };
  const txHash = normalizeTxHash(txRaw);
  if (!txHash) return { error: "That doesn't look like a transaction hash. Copy it from your wallet or the block explorer." };

  const ip = await clientIp();
  return withLock(`cdsub:${user.id}`, async (): Promise<DepositClaimState> => {
    const maxOpen = (await getSettings()).maxOpenDeposits;
    if ((await countOpenDeposits(user.id)) >= maxOpen) return { error: `You already have ${maxOpen} deposits waiting for review. Please wait for them to be processed.` };
    // The naira value isn't known until an admin credits it, so this only stops a member on a break or already at a deposit limit.
    const blocked = await rgDepositBlock(user.id, null);
    if (blocked) return { error: blocked };
    const wallet = await getOrAssignWallet(user, assetId);
    if (!wallet) return { error: "This coin isn't available for deposits right now." };
    const id = newId();
    try {
      await transact([
        op.create("crypto_deposits", id, {
          user_id: user.id, asset: assetId, amount_text: amount, from_address: fromAddress, wallet_id: wallet.id, to_address: wallet.address, tx_hash: txHash, status: "pending_review",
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
      if (creditNgn < 500) return { ok: false, error: `${formatMoney(creditNgn)} looks like the coin amount, not naira. Enter today's naira value of ${d.amount_text} ${label} (at least ₦500).` };
      if ((await kycOf(d.user_id)).status !== "verified") return { ok: false, error: "This customer isn't KYC-verified yet. Verify their identity first, or reject with a reason." };
      const kobo = Math.round(creditNgn * K);
      const cfg = await getSettings();
      const needsTwo = cfg.cryptoTwoApprovers && creditNgn > cfg.withdrawalThreshold;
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
            description: `${d.amount_text} ${label} deposit`, provider: "crypto", created_at: now,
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
    if (result.ok && result.status === "credited") {
      await rewardReferrerIfEligible(d.user_id);
      const cfg = await getSettings();
      await grantWelcomeFreeBet(d.user_id, { amount: cfg.welcomeFreeBet * K, minOdds: cfg.freeBetMinOdds, days: cfg.freeBetDays, minDeposit: cfg.cardMin * K });
      await grantDepositBonuses(d.user_id);
    }
    revalidatePath("/admin", "layout");
    revalidatePath("/dashboard", "layout");
    return result;
  });
}


// =================================================================================================================
// Admin: manage crypto wallets and pair members
// =================================================================================================================
export type WalletAdminState = { error?: string; success?: string } | undefined;

const short = (a: string) => `${a.slice(0, 8)}…${a.slice(-6)}`;

/** Add a company wallet address (checksum-validated). Members can be paired to it immediately. */
export async function addCryptoWallet(_prev: WalletAdminState, form: FormData): Promise<WalletAdminState> {
  const admin = await requireAdmin("deposits.review");
  const asset = String(form.get("asset") ?? "");
  const address = String(form.get("address") ?? "").replace(/\s/g, "");
  const label = String(form.get("label") ?? "").trim().slice(0, 100);
  if (!isAssetId(asset)) return { error: "Choose a coin." };
  if (!validAddress(asset, address)) {
    return { error: "That address failed its safety check for this coin (typo, wrong coin, or wrong network). Re-copy it from your wallet and choose the matching coin." };
  }
  const id = newId();
  try {
    await transact([
      op.create("crypto_wallets", id, { asset, address, label: label || null, status: "active", created_by: admin.id, created_at: nowIso() }),
      auditOp({ actor: admin, action: `added ${assetLabel(asset)} wallet ${short(address)}`, target: id, ip: await clientIp() }),
    ]);
  } catch (e) {
    if (isConflict(e)) return { error: "That address is already added for this coin." };
    console.error(e);
    return { error: "Couldn't save the wallet. Please try again." };
  }
  revalidatePath("/admin/crypto");
  return { success: `Added ${assetLabel(asset)} wallet. Members can be paired to it now.` };
}

export async function setCryptoWalletStatus(form: FormData): Promise<WalletAdminState> {
  const admin = await requireAdmin("deposits.review");
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || !["active", "disabled"].includes(status)) return { error: "Invalid request." };
  const w = await get<WalletRow>("crypto_wallets", id);
  if (!w) return { error: "Wallet not found." };
  await transact([
    op.update("crypto_wallets", id, { status }),
    auditOp({ actor: admin, action: `${status === "active" ? "enabled" : "disabled"} ${assetLabel(w.asset)} wallet ${short(w.address)}`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/crypto");
  return { success: status === "active" ? "Wallet enabled." : "Wallet disabled. Paired members move to another wallet the next time they deposit." };
}

/** Pair a specific member with a specific wallet (overrides automatic pairing) and tell the member. */
export async function pairMemberCrypto(_prev: WalletAdminState, form: FormData): Promise<WalletAdminState> {
  const admin = await requireAdmin("deposits.review");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const walletId = String(form.get("walletId") ?? "");
  if (!email || !/^[a-zA-Z0-9]{1,36}$/.test(walletId)) return { error: "Enter the member's email and choose a wallet." };
  const member = await findUserByEmail(email);
  if (!member) return { error: "No member with that email." };
  const w = await get<WalletRow>("crypto_wallets", walletId);
  if (!w || w.status !== "active") return { error: "Choose an active wallet." };

  return withLock(`cpair:${member.$id}:${w.asset}`, async (): Promise<WalletAdminState> => {
    const pid = cryptoPairingId(member.$id, w.asset);
    const exists = await get("crypto_pairings", pid);
    const now = nowIso();
    await transact([
      exists ? op.update("crypto_pairings", pid, { wallet_id: walletId }) : op.create("crypto_pairings", pid, { user_id: member.$id, asset: w.asset, wallet_id: walletId, created_at: now }),
      op.create("notifications", newId(), {
        user_id: member.$id, title: `Your ${assetLabel(w.asset)} deposit address`, body: "Your deposit address changed. Open Wallet → Deposit → Crypto for the new one, and only send to the address shown there.",
        read_at: null, created_at: now,
      }),
      auditOp({ actor: admin, action: `paired ${member.email} with ${assetLabel(w.asset)} wallet ${short(w.address)}`, target: member.$id, ip: await clientIp() }),
    ]);
    revalidatePath("/admin/crypto");
    return { success: `${member.name} now pays ${assetLabel(w.asset)} deposits into ${short(w.address)}` };
  });
}
