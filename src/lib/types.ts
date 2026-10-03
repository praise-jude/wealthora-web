/** Types shared between server queries and client components. Money values are in MAJOR units (naira). */
import type { CurrencyCode } from "./format";

export type KycStatus = "not_started" | "pending" | "rejected" | "additional_info" | "verified";
export type Range = "1M" | "6M" | "1Y" | "All";
export type TxKind = "deposit" | "investment" | "crypto" | "read" | "referral" | "promo" | "withdrawal" | "refund" | "other";
export type TxStatus = "Completed" | "Pending" | "Processing" | "Failed";
export type Risk = "Low" | "Medium" | "High";
export type HealthState = "ok" | "degraded" | "down";
export type QueueKind = "kyc" | "withdrawals" | "fraud" | "payments" | "approvals";
export type WithdrawalStatus = "pending_review" | "awaiting_second_approval" | "approved" | "paid" | "returned" | "rejected";

export type ChartPoint = { date: string; value: number };

export type DashboardData = {
  user: { name: string; kycStatus: KycStatus; kycReason: string | null };
  currency: CurrencyCode;
  hasUnread: boolean;
  balances: {
    total: number;
    funding: number;
    investmentValue: number;
    activeInvestments: number;
    reward: number;
    rewardPending: number;
  };
  /** Actual valuation-backed points over time. */
  performance: Record<Range, { actual: ChartPoint[] }>;
  investments: { id: string; name: string; units: number; status: string; value: number; returnPct: number }[];
  transactions: { id: string; kind: TxKind; label: string; ref: string; date: string; amount: number; status: TxStatus }[];
  referral: { code: string; rewardPerReferral: number; referred: number; verified: number; earned: number };
};

export type Withdrawal = {
  id: string;
  ref: string;
  user: string;
  kycLevel: string;
  amount: number;
  method: string;
  risk: Risk;
  status: WithdrawalStatus;
  firstApprover: string | null;
  /** True when the viewing admin gave the first approval (and so cannot give the second). */
  firstApprovedByViewer: boolean;
  decidedBy: string | null;
  reason: string | null;
  /** Full payout destination (bank + account, or wallet address). Admins with withdrawals.review only. */
  destination: string | null;
  payoutRef: string | null;
  createdAt: string;
};

export type AdminOverview = {
  metrics: { label: string; value: string; delta: string; negative?: boolean }[];
  moneyFlow: { period: string; deposits: number; investments: number; withdrawals: number }[];
  queue: { kind: QueueKind; label: string; sub: string; count: number; href: string }[];
  withdrawals: Withdrawal[];
  audit: { id: string; time: string; actor: string; action: string }[];
  health: { name: string; value: string; state: HealthState }[];
};

export type DepositStatus = "pending_review" | "awaiting_second_approval" | "credited" | "rejected";

/** A crypto deposit claim, as shown to the customer. */
export type MyCryptoDeposit = {
  id: string;
  asset: string;
  assetLabel: string;
  amountText: string;
  txHash: string;
  explorerUrl: string;
  status: DepositStatus;
  credited: number | null;
  reason: string | null;
  createdAt: string;
};

/** A crypto deposit claim, as shown to an admin reviewer. */
export type AdminCryptoDeposit = MyCryptoDeposit & {
  user: string;
  userKyc: string;
  kycVerified: boolean;
  fromAddress: string;
  ownAddress: string;
  memo: string;
  proposedCredit: number | null;
  firstApprover: string | null;
  firstApprovedByViewer: boolean;
  decidedBy: string | null;
};

export type BankDetails = {
  accountId: string;
  currency: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  note: string | null;
  /** The member's unique payment reference (put it in the transfer narration). */
  reference: string;
  /** Amount the admin asked this member to pay (major units), if any. */
  expectedAmount: number | null;
  /** True while the member still has to accept an account an admin assigned. */
  pairingPending: boolean;
  pairingId: string;
};

export type MyBankDeposit = {
  id: string;
  currency: string;
  amount: number;
  bankName: string;
  reference: string;
  status: DepositStatus;
  credited: number | null;
  reason: string | null;
  createdAt: string;
};

export type AdminBankDeposit = MyBankDeposit & {
  user: string;
  userKyc: string;
  kycVerified: boolean;
  senderName: string;
  accountNumber: string;
  memo: string;
  proposedCredit: number | null;
  firstApprover: string | null;
  firstApprovedByViewer: boolean;
  decidedBy: string | null;
};

export type BankAccountAdmin = {
  id: string;
  currency: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  note: string | null;
  status: "active" | "disabled";
  members: number;
  createdAt: string;
};

export type PairingAdmin = { id: string; member: string; email: string; currency: string; account: string; expectedAmount: number | null; accepted: boolean; createdAt: string };

export type CryptoWalletAdmin = {
  id: string;
  asset: string;
  address: string;
  label: string | null;
  status: "active" | "disabled";
  members: number;
  createdAt: string;
};

export type CryptoPairingAdmin = { id: string; member: string; email: string; asset: string; address: string; createdAt: string };

/** The wallet a member pays into for one coin, with a ready-made QR code. */
export type MyCryptoWallet = { walletId: string; address: string; qr: string };
