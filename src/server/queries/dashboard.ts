import "server-only";
import { formatDayLabel } from "@/lib/format";
import type { ChartPoint, DashboardData, KycStatus, Range, TxKind, TxStatus } from "@/lib/types";
import { count, first, getMany, list, listAll, Q, type Row } from "../appwrite";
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
  investment: "investment",
  read: "read",
  referral: "referral",
  promo: "promo",
  withdrawal_hold: "withdrawal",
  withdrawal_release: "refund",
  investment_payout: "investment",
};
const statusMap: Record<string, TxStatus> = { completed: "Completed", pending: "Pending", processing: "Processing", failed: "Failed" };

const rangeDays: Record<Exclude<Range, "All">, number> = { "1M": 30, "6M": 182, "1Y": 365 };
const POINTS = 12;
const PROJECTED_POINTS = 3;

type Snap = { date: string; value: number };

function buildPerformance(snaps: Snap[], rate: number): DashboardData["performance"] {
  const empty = { actual: [], projected: [] };
  if (snaps.length === 0) return { "1M": empty, "6M": empty, "1Y": empty, All: empty };

  const today = new Date();
  const firstDays = Math.max(1, Math.round((today.getTime() - new Date(snaps[0]!.date).getTime()) / 86_400_000));
  const valueAt = (date: Date): number => {
    const key = date.toISOString().slice(0, 10);
    let v = 0;
    for (const s of snaps) {
      if (s.date > key) break;
      v = s.value;
    }
    return v / K;
  };

  const build = (days: number) => {
    const step = days / (POINTS - 1);
    const actual: ChartPoint[] = [];
    for (let i = POINTS - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * step * 86_400_000);
      actual.push({ date: d.toISOString().slice(0, 10), value: valueAt(d) });
    }
    const last = actual[actual.length - 1]!.value;
    const projected: ChartPoint[] = [];
    for (let k = 1; k <= PROJECTED_POINTS; k++) {
      const d = new Date(today.getTime() + k * step * 86_400_000);
      // Projection from the weighted target return of current holdings. An estimate, never a guarantee.
      projected.push({ date: d.toISOString().slice(0, 10), value: Math.round(last * Math.pow(1 + rate, (k * step) / 365)) });
    }
    return { actual, projected };
  };

  return { "1M": build(rangeDays["1M"]), "6M": build(rangeDays["6M"]), "1Y": build(rangeDays["1Y"]), All: build(firstDays) };
}

type InvRow = { property_id: string; units: number; amount: number; current_value: number; status: string };

export async function getDashboardData(user: SessionUser): Promise<DashboardData> {
  const [kyc, ledger, invs, snapRows, referred, unread] = await Promise.all([
    kycOf(user.id),
    listAll<LedgerRow>("ledger_entries", [Q.equal("user_id", user.id)]),
    listAll<InvRow>("investments", [Q.equal("user_id", user.id), Q.notEqual("status", "closed")]),
    listAll<{ date: string; value: number }>("portfolio_snapshots", [Q.equal("user_id", user.id), Q.asc("date"), Q.select(["date", "value"])]),
    list<{ x: string }>("users", [Q.equal("referred_by", user.id), Q.limit(1000), Q.select([])]),
    count("notifications", [Q.equal("user_id", user.id), Q.isNull("read_at")]),
  ]);

  const [props, verifiedReferrals] = await Promise.all([
    getMany<{ name: string; target_annual_bps: number }>("properties", invs.map((i) => i.property_id)),
    referred.rows.length ? count("kyc_submissions", [Q.equal("user_id", referred.rows.map((r) => r.$id)), Q.equal("status", "verified")]) : Promise.resolve(0),
  ]);

  const funding = fundingFrom(ledger) / K;
  const completedReward = ledger.filter((r) => r.wallet === "reward" && r.status === "completed").reduce((s, r) => s + r.amount, 0);
  const pendingReward = ledger.filter((r) => r.wallet === "reward" && (r.status === "pending" || r.status === "processing") && r.amount > 0).reduce((s, r) => s + r.amount, 0);
  const referralEarned = ledger.filter((r) => r.kind === "referral" && r.status === "completed").reduce((s, r) => s + r.amount, 0);
  const investmentValue = invs.reduce((s, i) => s + i.current_value, 0) / K;
  const rewardBal = completedReward / K;

  // Weighted target return of current holdings, used only for the projected (not guaranteed) bars.
  const weighted = invs.reduce((s, i) => s + i.current_value * (props.get(i.property_id)?.target_annual_bps ?? 0), 0);
  const totalValue = invs.reduce((s, i) => s + i.current_value, 0);
  const rate = totalValue ? weighted / totalValue / 10_000 : 0;

  const now = new Date();
  const investments = [...invs]
    .sort((a, b) => b.current_value - a.current_value)
    .slice(0, 5)
    .map((i, n) => ({
      id: `${i.property_id}-${n}`,
      name: props.get(i.property_id)?.name ?? "Property",
      units: i.units,
      status: i.status === "awaiting_payment" ? "Awaiting payment" : "Active",
      value: i.current_value / K,
    }));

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
      total: funding + investmentValue + rewardBal,
      funding,
      investmentValue,
      activeInvestments: invs.length,
      reward: rewardBal,
      rewardPending: pendingReward / K,
    },
    performance: buildPerformance(snapRows, rate),
    investments,
    transactions,
    referral: { code: user.referralCode, rewardPerReferral: (await getSettings()).referralReward, referred: referred.total, verified: verifiedReferrals, earned: referralEarned / K },
  };
}

export async function getHasUnread(userId: string): Promise<boolean> {
  return (await count("notifications", [Q.equal("user_id", userId), Q.isNull("read_at")])) > 0;
}

export type { Row };
