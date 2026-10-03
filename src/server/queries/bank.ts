import "server-only";
import { BANK_CURRENCIES } from "@/lib/currency";
import { formatDateTime } from "@/lib/format";
import type { AdminBankDeposit, BankAccountAdmin, BankDetails, DepositStatus, MyBankDeposit, PairingAdmin } from "@/lib/types";
import { count, create, get, getMany, list, listAll, Q, update, withLock, isConflict, nowIso } from "../appwrite";
import type { SessionUser } from "../auth";
import { OPEN_DEPOSIT, memoFor } from "./deposits";

const K = 100;

export type AccountRow = {
  currency: string;
  bank_name: string;
  account_number: string;
  account_name: string;
  note: string | null;
  status: "active" | "disabled";
  created_at: string;
};

export const pairingId = (userId: string, currency: string) => `bp${userId}${currency}`;

/** Currencies that currently have at least one active account (members can only pay in these). */
export async function activeCurrencies(): Promise<string[]> {
  const rows = await listAll<{ currency: string }>("bank_accounts", [Q.equal("status", "active"), Q.select(["currency"])]);
  const have = new Set(rows.map((r) => r.currency));
  return BANK_CURRENCIES.filter((c) => have.has(c));
}

const toDetails = (id: string, a: AccountRow, userNumber: string, expectedKobo: number | null = null, pending = false, pairingRowId = ""): BankDetails => ({
  accountId: id,
  currency: a.currency,
  bankName: a.bank_name,
  accountNumber: a.account_number,
  accountName: a.account_name,
  note: a.note,
  reference: memoFor(userNumber),
  expectedAmount: expectedKobo ? expectedKobo / 100 : null,
  pairingPending: pending,
  pairingId: pairingRowId,
});

/**
 * The company account this member pays into for `currency`. Pairs on first use: the active account with the fewest
 * members, so accounts fill evenly. The pairing is permanent until an admin changes it or the account is disabled.
 */
export async function getOrAssignAccount(user: SessionUser, currency: string): Promise<BankDetails | null> {
  return withLock(`pair:${user.id}:${currency}`, async () => {
    const pid = pairingId(user.id, currency);
    const pairing = await get<{ account_id: string; expected_amount?: number | null; status?: string | null }>("bank_pairings", pid);
    if (pairing) {
      const acct = await get<AccountRow>("bank_accounts", pairing.account_id);
      if (acct && acct.status === "active") return toDetails(acct.$id, acct, user.number, pairing.expected_amount ?? null, pairing.status === "pending", pid);
    }
    const candidates = await listAll<AccountRow>("bank_accounts", [Q.equal("currency", currency), Q.equal("status", "active"), Q.asc("created_at")]);
    if (candidates.length === 0) return null;
    const used = await listAll<{ account_id: string }>("bank_pairings", [Q.equal("currency", currency), Q.select(["account_id"])]);
    const load = new Map<string, number>();
    for (const p of used) load.set(p.account_id, (load.get(p.account_id) ?? 0) + 1);
    const chosen = [...candidates].sort((a, b) => (load.get(a.$id) ?? 0) - (load.get(b.$id) ?? 0))[0]!;
    try {
      if (pairing) await update("bank_pairings", pid, { account_id: chosen.$id });
      else await create("bank_pairings", pid, { user_id: user.id, currency, account_id: chosen.$id, status: "accepted", created_at: nowIso() });
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
    return toDetails(chosen.$id, chosen, user.number, null, false, pid);
  });
}

/** Accounts an admin assigned that this member hasn't accepted yet (shown as a pop-up on their dashboard). */
export async function pendingPairingsFor(user: SessionUser): Promise<BankDetails[]> {
  const rows = await listAll<{ currency: string; account_id: string; expected_amount?: number | null }>("bank_pairings", [Q.equal("user_id", user.id), Q.equal("status", "pending")]);
  const out: BankDetails[] = [];
  for (const r of rows) {
    const acct = await get<AccountRow>("bank_accounts", r.account_id);
    if (acct && acct.status === "active") out.push(toDetails(acct.$id, acct, user.number, r.expected_amount ?? null, true, pairingId(user.id, r.currency)));
  }
  return out;
}

type DRow = {
  user_id: string;
  currency: string;
  amount: number;
  account_id: string;
  bank_name: string | null;
  account_number: string | null;
  sender_name: string;
  reference: string;
  status: DepositStatus;
  credit_amount: number | null;
  first_approver_id: string | null;
  decided_by: string | null;
  reason: string | null;
  created_at: string;
};

const mine = (r: { $id: string } & DRow): MyBankDeposit => ({
  id: r.$id,
  currency: r.currency,
  amount: r.amount / K,
  bankName: r.bank_name ?? "",
  reference: r.reference,
  status: r.status,
  credited: r.status === "credited" && r.credit_amount != null ? r.credit_amount / K : null,
  reason: r.reason,
  createdAt: formatDateTime(r.created_at),
});

export async function listMyBankDeposits(userId: string): Promise<MyBankDeposit[]> {
  const { rows } = await list<DRow>("bank_deposits", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(30)]);
  return rows.map(mine);
}

export const countOpenBankDeposits = (userId: string) => count("bank_deposits", [Q.equal("user_id", userId), Q.equal("status", OPEN_DEPOSIT)]);

export async function listBankDeposits(viewer: SessionUser, opts: { open?: boolean; decided?: boolean; limit?: number } = {}): Promise<AdminBankDeposit[]> {
  const filters = opts.open ? [Q.equal("status", OPEN_DEPOSIT)] : opts.decided ? [Q.equal("status", ["credited", "rejected"])] : [];
  const { rows } = await list<DRow>("bank_deposits", [...filters, Q.desc("created_at"), Q.limit(opts.limit ?? 100)]);
  const ids = rows.flatMap((r) => [r.user_id, r.first_approver_id, r.decided_by]).filter((x): x is string => !!x);
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [users, verified] = await Promise.all([
    getMany<{ name: string }>("users", ids),
    userIds.length ? list<{ user_id: string }>("kyc_submissions", [Q.equal("user_id", userIds.slice(0, 100)), Q.equal("status", "verified"), Q.limit(500), Q.select(["user_id"])]) : Promise.resolve({ rows: [] }),
  ]);
  const verifiedSet = new Set(verified.rows.map((k) => k.user_id));
  return rows.map((r) => ({
    ...mine(r),
    user: users.get(r.user_id)?.name ?? "Unknown user",
    userKyc: verifiedSet.has(r.user_id) ? "KYC verified" : "KYC not verified",
    kycVerified: verifiedSet.has(r.user_id),
    senderName: r.sender_name,
    accountNumber: r.account_number ?? "",
    memo: memoFor(users.get(r.user_id)?.$sequence ?? "?"),
    proposedCredit: r.credit_amount != null ? r.credit_amount / K : null,
    firstApprover: r.first_approver_id ? (users.get(r.first_approver_id)?.name ?? null) : null,
    firstApprovedByViewer: r.first_approver_id === viewer.id,
    decidedBy: r.decided_by ? (users.get(r.decided_by)?.name ?? null) : null,
  }));
}

export async function listBankAccounts(): Promise<BankAccountAdmin[]> {
  const [accounts, pairings] = await Promise.all([
    listAll<AccountRow>("bank_accounts", [Q.asc("currency"), Q.asc("created_at")]),
    listAll<{ account_id: string }>("bank_pairings", [Q.select(["account_id"])]),
  ]);
  const load = new Map<string, number>();
  for (const p of pairings) load.set(p.account_id, (load.get(p.account_id) ?? 0) + 1);
  return accounts.map((a) => ({
    id: a.$id,
    currency: a.currency,
    bankName: a.bank_name,
    accountNumber: a.account_number,
    accountName: a.account_name,
    note: a.note,
    status: a.status,
    members: load.get(a.$id) ?? 0,
    createdAt: formatDateTime(a.created_at),
  }));
}

export async function listPairings(limit = 40): Promise<PairingAdmin[]> {
  const { rows } = await list<{ user_id: string; currency: string; account_id: string; expected_amount?: number | null; status?: string | null; created_at: string }>("bank_pairings", [Q.desc("created_at"), Q.limit(limit)]);
  const [users, accounts] = await Promise.all([
    getMany<{ name: string; email: string }>("users", rows.map((r) => r.user_id)),
    getMany<AccountRow>("bank_accounts", rows.map((r) => r.account_id)),
  ]);
  return rows.map((r) => {
    const a = accounts.get(r.account_id);
    return {
      id: r.$id,
      member: users.get(r.user_id)?.name ?? "Unknown user",
      email: users.get(r.user_id)?.email ?? "",
      currency: r.currency,
      expectedAmount: r.expected_amount ? r.expected_amount / 100 : null,
      accepted: r.status !== "pending",
      account: a ? `${a.bank_name} · ${a.account_number}${a.status === "disabled" ? " (disabled)" : ""}` : "(removed)",
      createdAt: formatDateTime(r.created_at),
    };
  });
}
