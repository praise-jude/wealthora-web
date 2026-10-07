"use server";

import { revalidatePath } from "next/cache";
import { rewardReferrerIfEligible } from "@/server/referrals";
import { accountNumberProblem, isBankCurrency } from "@/lib/currency";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import type { BankDetails, DepositStatus } from "@/lib/types";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, findUserByEmail, requireAdmin, requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { countOpenBankDeposits, getOrAssignAccount, pairingId, type AccountRow } from "@/server/queries/bank";
import { countOpenDeposits } from "@/server/queries/deposits";
import { grantDepositBonuses, grantWelcomeFreeBet } from "@/server/promos";
import { rgDepositBlock } from "@/server/rg";

const K = 100;

// =================================================================================================================
// Member side
// =================================================================================================================

/** The company account this member should pay into for a currency (pairs them on first use). */
export async function getMyBankAccount(currency: string): Promise<BankDetails | null> {
  const user = await requireUser();
  if (!isBankCurrency(currency)) return null;
  return getOrAssignAccount(user, currency);
}

export type BankClaimState = { error?: string; success?: string } | undefined;

/**
 * "I've paid": the member reports a transfer. Nothing is credited here; an admin must find it on the bank statement.
 * The transfer reference must be unique per currency, so one transfer can only be claimed once.
 */
export async function submitBankDeposit(_prev: BankClaimState, form: FormData): Promise<BankClaimState> {
  const user = await requireUser();
  const currency = String(form.get("currency") ?? "");
  const amountText = String(form.get("amount") ?? "").trim().replace(/,/g, "");
  const senderName = String(form.get("senderName") ?? "").trim().replace(/\s+/g, " ");
  const reference = String(form.get("reference") ?? "").trim().replace(/\s+/g, " ");

  if (!isBankCurrency(currency)) return { error: "Choose a currency." };
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(amountText) || Number(amountText) <= 0) return { error: "Enter the amount you transferred, for example 250000." };
  if (senderName.length < 2 || senderName.length > 150) return { error: "Enter the name on the account you paid from." };
  if (reference.length < 6 || reference.length > 100 || !/^[A-Za-z0-9 ._/#-]+$/.test(reference)) return { error: "Enter the transaction reference or session ID from your bank app or receipt (6–100 letters and digits)." };

  const ip = await clientIp();
  return withLock(`cdsub:${user.id}`, async (): Promise<BankClaimState> => {
    const [bank, crypto] = await Promise.all([countOpenBankDeposits(user.id), countOpenDeposits(user.id)]);
    const maxOpen = (await getSettings()).maxOpenDeposits;
    if (bank + crypto >= maxOpen) return { error: `You already have ${maxOpen} deposits waiting for review. Please wait for them to be processed.` };
    // Limits and breaks the member set for themselves. A foreign-currency amount has no naira value yet, so it is only stopped once a limit is already reached.
    const blocked = await rgDepositBlock(user.id, currency === "NGN" ? Math.round(Number(amountText) * K) : null);
    if (blocked) return { error: blocked };
    const details = await getOrAssignAccount(user, currency);
    if (!details) return { error: `Bank transfers in ${currency} aren't available right now.` };
    if (details.pairingPending) return { error: "Please accept your assigned deposit account first (see the prompt on your dashboard)." };

    const id = newId();
    const amount = Math.round(Number(amountText) * K);
    try {
      await transact([
        op.create("bank_deposits", id, {
          user_id: user.id, currency, amount, account_id: details.accountId, bank_name: details.bankName, account_number: details.accountNumber,
          sender_name: senderName, reference, ref_key: `${currency}:${reference.toLowerCase().replace(/\s+/g, "")}`, status: "pending_review", created_at: nowIso(),
        }),
        auditOp({ actor: user, action: `submitted ${formatMoney(amount / K, currency as CurrencyCode)} bank transfer for review`, target: id, ip }),
      ]);
    } catch (e) {
      if (isConflict(e)) return { error: "That transfer reference has already been submitted. Each transfer can only be claimed once." };
      console.error(e);
      return { error: "Couldn't save your deposit. Please try again." };
    }
    return { success: "Received. Our team will confirm the transfer on the bank statement and credit your Funding wallet, usually within a few hours." };
  });
}

// =================================================================================================================
// Admin: review claims
// =================================================================================================================
export type BankDecision = { ok: true; status: DepositStatus; message: string } | { ok: false; error: string };

type BRow = {
  user_id: string;
  currency: string;
  amount: number;
  reference: string;
  status: DepositStatus;
  credit_amount: number | null;
  first_approver_id: string | null;
};

/** Verify on the bank statement, then credit (NGN value) or reject, with a reason. Same two-admin rule as withdrawals. */
export async function decideBankDeposit(form: FormData): Promise<BankDecision> {
  const admin = await requireAdmin("deposits.review");
  const id = String(form.get("id") ?? "");
  const decision = form.get("decision");
  const reason = String(form.get("reason") ?? "").trim();
  const creditNgn = Math.round(Number(String(form.get("credit") ?? "").replace(/[,₦\s]/g, "")) * K) / K;
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || (decision !== "approve" && decision !== "reject")) return { ok: false, error: "Invalid request." };
  if (reason.length < 5) return { ok: false, error: "Give a reason of at least 5 characters (for example the bank statement line). It is stored in the audit log." };
  if (reason.length > 500) return { ok: false, error: "Reason is too long (500 characters max)." };
  const ip = await clientIp();

  return withLock(`bdep:${id}`, async (): Promise<BankDecision> => {
    const d = await get<BRow>("bank_deposits", id);
    if (!d) return { ok: false, error: "Deposit not found." };
    if (d.status !== "pending_review" && d.status !== "awaiting_second_approval") return { ok: false, error: `This deposit was already ${d.status.replace("_", " ")}.` };
    if (d.user_id === admin.id) return { ok: false, error: "You can't review your own deposit." };

    const claimed = formatMoney(d.amount / K, d.currency as CurrencyCode);
    const now = nowIso();
    const notify = (title: string, body: string): Op => op.create("notifications", newId(), { user_id: d.user_id, title, body, read_at: null, created_at: now });
    let ops: Op[];
    let result: BankDecision;

    if (decision === "reject") {
      ops = [
        op.update("bank_deposits", id, { status: "rejected", decided_by: admin.id, decided_at: now, reason }),
        notify("Bank transfer not credited", `Your ${claimed} transfer (ref ${d.reference}) could not be credited. Reason: ${reason}. Contact support with your receipt if you believe this is a mistake.`),
        auditOp({ actor: admin, action: `rejected ${claimed} bank transfer (ref ${d.reference})`, target: id, reason, ip }, `bd${id}s9`),
      ];
      result = { ok: true, status: "rejected", message: "Rejected" };
    } else {
      if (!Number.isFinite(creditNgn) || creditNgn <= 0 || creditNgn > 5_000_000_000) return { ok: false, error: "Enter the amount in naira to credit." };
      const kobo = Math.round(creditNgn * K);
      const needsTwo = creditNgn > (await getSettings()).withdrawalThreshold;
      const amount = formatMoney(creditNgn);
      if (needsTwo && d.status === "pending_review") {
        ops = [
          op.update("bank_deposits", id, { status: "awaiting_second_approval", first_approver_id: admin.id, first_approved_at: now, credit_amount: kobo }),
          auditOp({ actor: admin, action: `gave first approval to credit ${amount} for ${claimed} bank transfer (second approver required)`, target: id, reason, ip }, `bd${id}s1`),
        ];
        result = { ok: true, status: "awaiting_second_approval", message: "1st approval" };
      } else {
        if (needsTwo && d.first_approver_id === admin.id) return { ok: false, error: "A different admin must give the second approval." };
        if (needsTwo && d.credit_amount !== kobo) return { ok: false, error: `The credit must match the first approver's amount: ${formatMoney((d.credit_amount ?? 0) / K)}.` };
        const ref = `DEP-${id.slice(0, 6).toUpperCase()}`;
        ops = [
          op.update("bank_deposits", id, { status: "credited", credit_amount: kobo, decided_by: admin.id, decided_at: now, reason, ledger_ref: ref }),
          // Deterministic id: a transfer can only ever be credited once.
          op.create("ledger_entries", `bd${id}`, {
            user_id: d.user_id, wallet: "funding", amount: kobo, kind: "deposit", status: "completed", ref,
            description: `Bank transfer · ${d.currency}`, provider: "bank", created_at: now,
          }),
          notify("Bank transfer credited", `${amount} was added to your Funding wallet for your ${claimed} transfer.`),
          auditOp({ actor: admin, action: `credited ${amount} for ${claimed} bank transfer${needsTwo ? " (second approval)" : ""}`, target: id, reason, ip }, `bd${id}s9`),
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
// Admin: manage bank accounts and pair members
// =================================================================================================================
export type AdminActionState = { error?: string; success?: string } | undefined;

/** Add a company bank account members can pay into. Takes effect immediately. */
export async function addBankAccount(_prev: AdminActionState, form: FormData): Promise<AdminActionState> {
  const admin = await requireAdmin("deposits.review");
  const currency = String(form.get("currency") ?? "").toUpperCase();
  const bankName = String(form.get("bankName") ?? "").trim().replace(/\s+/g, " ");
  const accountNumber = String(form.get("accountNumber") ?? "").replace(/\s/g, "");
  const accountName = String(form.get("accountName") ?? "").trim().replace(/\s+/g, " ");
  const note = String(form.get("note") ?? "").trim().slice(0, 300);
  if (!isBankCurrency(currency)) return { error: "Choose a currency." };
  if (bankName.length < 2 || bankName.length > 100) return { error: "Enter the bank name." };
  if (accountName.length < 2 || accountName.length > 150) return { error: "Enter the account name exactly as the bank shows it." };
  const problem = accountNumberProblem(currency, accountNumber);
  if (problem) return { error: problem };

  const id = newId();
  try {
    await transact([
      op.create("bank_accounts", id, { currency, bank_name: bankName, account_number: accountNumber, account_name: accountName, note: note || null, status: "active", created_by: admin.id, created_at: nowIso() }),
      auditOp({ actor: admin, action: `added ${currency} bank account ${bankName} ****${accountNumber.slice(-4)}`, target: id, ip: await clientIp() }),
    ]);
  } catch (e) {
    if (isConflict(e)) return { error: "That account number is already added for this currency." };
    console.error(e);
    return { error: "Couldn't save the account. Please try again." };
  }
  revalidatePath("/admin/payments");
  return { success: `Added ${bankName} ${accountNumber}. Members can be paired to it now.` };
}

/** Enable or disable an account. Members paired to a disabled account are re-paired automatically next time they deposit. */
export async function setBankAccountStatus(form: FormData): Promise<AdminActionState> {
  const admin = await requireAdmin("deposits.review");
  const id = String(form.get("id") ?? "");
  const status = String(form.get("status") ?? "");
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || !["active", "disabled"].includes(status)) return { error: "Invalid request." };
  const acct = await get<AccountRow>("bank_accounts", id);
  if (!acct) return { error: "Account not found." };
  await transact([
    op.update("bank_accounts", id, { status }),
    auditOp({ actor: admin, action: `${status === "active" ? "enabled" : "disabled"} ${acct.currency} bank account ${acct.bank_name} ****${acct.account_number.slice(-4)}`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/payments");
  return { success: status === "active" ? "Account enabled." : "Account disabled. Paired members move to another account on their next deposit." };
}

/** Pair a specific member with a specific account (overrides the automatic pairing) and tell the member. */
export async function pairMember(_prev: AdminActionState, form: FormData): Promise<AdminActionState> {
  const admin = await requireAdmin("deposits.review");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const accountId = String(form.get("accountId") ?? "");
  if (!email || !/^[a-zA-Z0-9]{1,36}$/.test(accountId)) return { error: "Enter the member's email and choose an account." };
  const amountRaw = String(form.get("amount") ?? "").replace(/[,₦$£€s]/g, "");
  const amount = amountRaw === "" ? null : Number(amountRaw);
  if (amount !== null && (!Number.isFinite(amount) || amount <= 0 || amount > 5_000_000_000)) return { error: "Enter the amount as a number above zero, or leave it blank." };
  const expected = amount === null ? null : Math.round(amount * 100);
  const member = await findUserByEmail(email);
  if (!member) return { error: "No member with that email." };
  const acct = await get<AccountRow>("bank_accounts", accountId);
  if (!acct || acct.status !== "active") return { error: "Choose an active account." };

  return withLock(`pair:${member.$id}:${acct.currency}`, async (): Promise<AdminActionState> => {
    const pid = pairingId(member.$id, acct.currency);
    const exists = await get("bank_pairings", pid);
    const now = nowIso();
    await transact([
      exists
        ? op.update("bank_pairings", pid, { account_id: accountId, expected_amount: expected, status: "pending", accepted_at: null })
        : op.create("bank_pairings", pid, { user_id: member.$id, currency: acct.currency, account_id: accountId, expected_amount: expected, status: "pending", created_at: now }),
      op.create("notifications", newId(), {
        user_id: member.$id, title: `Your ${acct.currency} deposit account`, body: `Pay ${expected ? `${formatMoney(expected / 100, acct.currency as CurrencyCode)} ` : `${acct.currency} deposits `}to ${acct.bank_name} ${acct.account_number} (${acct.account_name}). Open your dashboard and accept it to start paying.`,
        read_at: null, created_at: now,
      }),
      auditOp({ actor: admin, action: `paired ${member.email} with ${acct.currency} account ${acct.bank_name} ****${acct.account_number.slice(-4)}`, target: member.$id, ip: await clientIp() }),
    ]);
    revalidatePath("/admin/payments");
    return { success: `${member.name} now pays ${expected ? formatMoney(expected / 100, acct.currency as CurrencyCode) + " " : `${acct.currency} deposits `}into ${acct.bank_name} ${acct.account_number}.` };
  });
}


export type AcceptState = { error?: string; success?: string } | undefined;

/** The member accepts the account an admin assigned. Until then they can't submit a transfer to it. */
export async function acceptPairing(pairingRowId: string): Promise<AcceptState> {
  const user = await requireUser();
  if (!/^[a-zA-Z0-9]{1,60}$/.test(pairingRowId)) return { error: "Invalid request." };
  const p = await get<{ user_id: string; account_id: string; status?: string | null; currency: string }>("bank_pairings", pairingRowId);
  if (!p || p.user_id !== user.id) return { error: "That assignment wasn't found." };
  if (p.status !== "pending") return { success: "Already accepted." };
  await transact([
    op.update("bank_pairings", pairingRowId, { status: "accepted", accepted_at: nowIso() }),
    auditOp({ actor: user, action: `accepted the ${p.currency} deposit account assigned by an admin`, target: user.id, ip: await clientIp() }),
  ]);
  revalidatePath("/dashboard", "layout");
  revalidatePath("/admin/payments");
  return { success: "Accepted. You can now pay into this account." };
}
