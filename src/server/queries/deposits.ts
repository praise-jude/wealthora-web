import "server-only";
import { assetLabel, cryptoAssets, explorerUrl } from "@/lib/crypto";
import { formatDateTime } from "@/lib/format";
import type { AdminCryptoDeposit, DepositStatus, MyCryptoDeposit } from "@/lib/types";
import { count, getMany, list, Q } from "../appwrite";
import type { SessionUser } from "../auth";

const K = 100;
export const OPEN_DEPOSIT = ["pending_review", "awaiting_second_approval"];

type DRow = {
  user_id: string;
  asset: string;
  amount_text: string;
  from_address: string;
  tx_hash: string;
  status: DepositStatus;
  credit_amount: number | null;
  first_approver_id: string | null;
  decided_by: string | null;
  reason: string | null;
  created_at: string;
};

export const memoFor = (userNumber: string) => `WLT-${userNumber}`;

const mine = (r: { $id: string } & DRow): MyCryptoDeposit => ({
  id: r.$id,
  asset: r.asset,
  assetLabel: assetLabel(r.asset),
  amountText: r.amount_text,
  txHash: r.tx_hash,
  explorerUrl: explorerUrl(r.asset, r.tx_hash),
  status: r.status,
  credited: r.status === "credited" && r.credit_amount != null ? r.credit_amount / K : null,
  reason: r.reason,
  createdAt: formatDateTime(r.created_at),
});

export async function listMyCryptoDeposits(userId: string): Promise<MyCryptoDeposit[]> {
  const { rows } = await list<DRow>("crypto_deposits", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(30)]);
  return rows.map(mine);
}

export async function countOpenDeposits(userId: string): Promise<number> {
  return count("crypto_deposits", [Q.equal("user_id", userId), Q.equal("status", OPEN_DEPOSIT)]);
}

export async function listCryptoDeposits(viewer: SessionUser, opts: { open?: boolean; decided?: boolean; limit?: number } = {}): Promise<AdminCryptoDeposit[]> {
  const filters = opts.open ? [Q.equal("status", OPEN_DEPOSIT)] : opts.decided ? [Q.equal("status", ["credited", "rejected"])] : [];
  const { rows } = await list<DRow>("crypto_deposits", [...filters, Q.desc("created_at"), Q.limit(opts.limit ?? 100)]);

  const ids = rows.flatMap((r) => [r.user_id, r.first_approver_id, r.decided_by]).filter((x): x is string => !!x);
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [users, verified] = await Promise.all([
    getMany<{ name: string }>("users", ids),
    userIds.length ? list<{ user_id: string }>("kyc_submissions", [Q.equal("user_id", userIds.slice(0, 100)), Q.equal("status", "verified"), Q.limit(500), Q.select(["user_id"])]) : Promise.resolve({ rows: [] }),
  ]);
  const verifiedSet = new Set(verified.rows.map((k) => k.user_id));
  const addresses = new Map(cryptoAssets().map((a) => [a.id as string, a.address]));

  return rows.map((r) => ({
    ...mine(r),
    user: users.get(r.user_id)?.name ?? "Unknown user",
    userKyc: verifiedSet.has(r.user_id) ? "KYC verified" : "KYC not verified",
    kycVerified: verifiedSet.has(r.user_id),
    fromAddress: r.from_address,
    ownAddress: addresses.get(r.asset) ?? "(asset disabled)",
    memo: memoFor(users.get(r.user_id)?.$sequence ?? "?"),
    proposedCredit: r.credit_amount != null ? r.credit_amount / K : null,
    firstApprover: r.first_approver_id ? (users.get(r.first_approver_id)?.name ?? null) : null,
    firstApprovedByViewer: r.first_approver_id === viewer.id,
    decidedBy: r.decided_by ? (users.get(r.decided_by)?.name ?? null) : null,
  }));
}
