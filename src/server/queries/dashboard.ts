import "server-only";
import { formatDayLabel } from "@/lib/format";
import type { DashboardData, KycStatus, TxKind, TxStatus } from "@/lib/types";
import { count, first, list, listAll, Q, type Row } from "../appwrite";
import type { SessionUser } from "../auth";
import { getSettings } from "../settings";

const K = 100;

export type LedgerRow = {
  user_id: string;
  wallet: "funding" | "reward";
  amount: number;
  kind: string;
  status: string;
  ref: string;
  description: string;
  created_at: string;
};

export async function kycOf(userId: string): Promise<{ status: KycStatus; level: number; reason: string | null }> {
  const row = await first<{ status: KycStatus; level: number | null; reason: string | null }>("kyc_submissions", [Q.equal("user_id", userId), Q.desc("created_at")]);
  return row ? { status: row.status, level: row.level ?? 1, reason: row.reason } : { status: "not_started", level: 0, reason: null };
}

/** Funding balance in kobo: completed entries plus reserved (pending/processing) debits. */
export function fundingFrom(rows: Pick<LedgerRow, "wallet" | "amount" | "status">[]): number {
  return rows.reduce((s, r) => (r.wallet === "funding" && (r.status === "completed" || (r.amount < 0 && (r.status === "pending" || r.status === "processing"))) ? s + r.amount : s), 0);
}

export async function fundingBalance(userId: string): Promise<number> {
  return fundingFrom(await listAll<LedgerRow>("ledger_entries", [Q.equal("user_id", userId), Q.equal("wallet", "funding"), Q.select(["wallet", "amount", "status"])]));
}

const kindMap: Record<string, TxKind> = {
  deposit: "deposit",
  crypto_deposit: "crypto",
  read: "read",
  referral: "referral",
  promo: "promo",
  withdrawal_hold: "withdrawal",
  withdrawal_release: "refund",
  bet_stake: "investment",
  bet_win: "investment",
  bet_cashout: "investment",
  bet_refund: "refund",
  commission: "referral",
  agent_deposit: "deposit",
  agent_cash_in: "deposit",
  agent_fund: "withdrawal",
  agent_cash_hold: "withdrawal",
  gift_sent: "promo",
  transfer_in: "deposit",
  transfer_out: "withdrawal",
  bill_payment: "withdrawal",
  bill_refund: "refund",
  tips_pro: "withdrawal",
  ad_payment: "withdrawal",
  ad_refund: "refund",
  id_check_fee: "withdrawal",
  id_check: "withdrawal",
  id_check_refund: "refund",
};
const statusMap: Record<string, TxStatus> = { completed: "Completed", pending: "Pending", processing: "Processing", failed: "Failed" };

export async function getDashboardData(user: SessionUser): Promise<DashboardData> {
  const [kyc, ledger, referred, unread] = await Promise.all([
    kycOf(user.id),
    listAll<LedgerRow>("ledger_entries", [Q.equal("user_id", user.id)]),
    list<{ x: string }>("users", [Q.equal("referred_by", user.id), Q.limit(1000), Q.select([])]),
    count("notifications", [Q.equal("user_id", user.id), Q.isNull("read_at")]),
  ]);

  const verifiedReferrals = referred.rows.length ? await count("kyc_submissions", [Q.equal("user_id", referred.rows.map((r) => r.$id)), Q.equal("status", "verified")]) : 0;

  const funding = fundingFrom(ledger) / K;
  const completedReward = ledger.filter((r) => r.wallet === "reward" && r.status === "completed").reduce((s, r) => s + r.amount, 0);
  const pendingReward = ledger.filter((r) => r.wallet === "reward" && (r.status === "pending" || r.status === "processing") && r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const referralEarned = ledger.filter((r) => r.kind === "referral" && r.status === "completed").reduce((s, r) => s + r.amount, 0);
  const rewardBal = completedReward / K;

  const now = new Date();
  const transactions = [...ledger]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)
    .map((t) => ({
      id: t.ref,
      kind: kindMap[t.kind] ?? ("other" as TxKind),
      label: t.description,
      ref: t.ref,
      date: formatDayLabel(t.created_at, now),
      amount: t.amount / K,
      status: statusMap[t.status] ?? ("Pending" as TxStatus),
    }));

  return {
    user: { name: user.name, kycStatus: kyc.status, kycReason: kyc.reason },
    currency: user.currency,
    hasUnread: unread > 0,
    balances: {
      total: funding + rewardBal,
      funding,
      reward: rewardBal,
      rewardPending: pendingReward / K,
    },
    transactions,
    referral: { code: user.referralCode, rewardPerReferral: (await getSettings()).referralReward, referred: referred.total, verified: verifiedReferrals, earned: referralEarned / K },
  };
}

export async function getHasUnread(userId: string): Promise<boolean> {
  return (await count("notifications", [Q.equal("user_id", userId), Q.isNull("read_at")])) > 0;
}

export type { Row };
