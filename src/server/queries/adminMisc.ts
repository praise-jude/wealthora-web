import "server-only";
import { formatDateTime } from "@/lib/format";
import { getMany, list, listAll, Q } from "../appwrite";

const K = 100;

// ---------------- Fraud ----------------
export type FlagRow = { id: string; kind: string; detail: string; status: string; note: string; when: string; userId: string | null; member: string; email: string };

export async function listFlags(filter: "open" | "confirmed" | "dismissed" | "all"): Promise<FlagRow[]> {
  const { rows } = await list<{ user_id: string | null; kind: string; detail: string; status: string; note: string | null; created_at: string }>("fraud_flags", [
    ...(filter === "all" ? [] : [Q.equal("status", filter)]),
    Q.desc("created_at"),
    Q.limit(100),
  ]);
  const users = await getMany<{ name: string; email: string }>("users", rows.map((r) => r.user_id).filter((x): x is string => Boolean(x)));
  return rows.map((r) => ({
    id: r.$id,
    kind: r.kind,
    detail: r.detail,
    status: r.status,
    note: r.note ?? "",
    when: formatDateTime(r.created_at),
    userId: r.user_id,
    member: r.user_id ? (users.get(r.user_id)?.name ?? "Unknown") : "—",
    email: r.user_id ? (users.get(r.user_id)?.email ?? "") : "",
  }));
}

// ---------------- Wallets ----------------
type L = { user_id: string; wallet: string; amount: number; kind: string; status: string; ref: string; description: string; created_at: string };

export async function walletsOverview() {
  const rows = await listAll<L>("ledger_entries", [Q.select(["user_id", "wallet", "amount", "kind", "status", "ref", "description", "created_at"])]);
  const counted = (r: L) => r.status === "completed" || (r.amount < 0 && (r.status === "pending" || r.status === "processing"));
  const funding = new Map<string, number>();
  let reward = 0;
  let fundingTotal = 0;
  for (const r of rows) {
    if (!counted(r)) continue;
    if (r.wallet === "funding") {
      funding.set(r.user_id, (funding.get(r.user_id) ?? 0) + r.amount);
      fundingTotal += r.amount;
    } else if (r.status === "completed") reward += r.amount;
  }
  const top = [...funding.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const recent = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25);
  const users = await getMany<{ name: string; email: string }>("users", [...top.map(([u]) => u), ...recent.map((r) => r.user_id)]);
  return {
    fundingTotal: fundingTotal / K,
    rewardTotal: reward / K,
    holders: [...funding.values()].filter((v) => v > 0).length,
    top: top.map(([u, v]) => ({ id: u, name: users.get(u)?.name ?? "Unknown", email: users.get(u)?.email ?? "", balance: v / K })),
    recent: recent.map((r) => ({
      id: (r as unknown as { $id: string }).$id,
      ref: r.ref,
      member: users.get(r.user_id)?.name ?? "Unknown",
      description: r.description,
      wallet: r.wallet,
      amount: r.amount / K,
      status: r.status,
      when: formatDateTime(r.created_at),
    })),
  };
}

// ---------------- Rewards & referrals ----------------
export async function rewardsOverview() {
  const rows = await listAll<{ user_id: string; amount: number; kind: string; status: string; ref: string; description: string; created_at: string }>("ledger_entries", [
    Q.equal("wallet", "reward"),
    Q.select(["user_id", "amount", "kind", "status", "ref", "description", "created_at"]),
  ]);
  const paid = rows.filter((r) => r.status === "completed" && r.amount > 0);
  const byKind = new Map<string, number>();
  for (const r of paid) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + r.amount);
  const recent = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25);
  const users = await getMany<{ name: string }>("users", recent.map((r) => r.user_id));
  return {
    total: paid.reduce((s, r) => s + r.amount, 0) / K,
    pending: rows.filter((r) => (r.status === "pending" || r.status === "processing") && r.amount > 0).reduce((s, r) => s + r.amount, 0) / K,
    byKind: [...byKind].map(([kind, v]) => ({ kind, amount: v / K })).sort((a, b) => b.amount - a.amount),
    recent: recent.map((r) => ({ ref: r.ref, member: users.get(r.user_id)?.name ?? "Unknown", description: r.description, amount: r.amount / K, status: r.status, when: formatDateTime(r.created_at) })),
  };
}

export async function referralsOverview() {
  const referred = await listAll<{ referred_by: string }>("users", [Q.isNotNull("referred_by"), Q.select(["referred_by"])]);
  const verified = await listAll<{ user_id: string }>("kyc_submissions", [Q.equal("status", "verified"), Q.select(["user_id"])]);
  const verifiedIds = new Set(verified.map((v) => v.user_id));
  const counts = new Map<string, { joined: number; verified: number }>();
  for (const r of referred) {
    const c = counts.get(r.referred_by) ?? { joined: 0, verified: 0 };
    c.joined += 1;
    if (verifiedIds.has(r.$id)) c.verified += 1;
    counts.set(r.referred_by, c);
  }
  const top = [...counts].sort((a, b) => b[1].joined - a[1].joined).slice(0, 25);
  const users = await getMany<{ name: string; email: string; referral_code: string }>("users", top.map(([u]) => u));
  return {
    totalReferred: referred.length,
    referrers: counts.size,
    top: top.map(([u, c]) => ({ id: u, name: users.get(u)?.name ?? "Unknown", email: users.get(u)?.email ?? "", code: users.get(u)?.referral_code ?? "", ...c })),
  };
}

// ---------------- Free bets ----------------
export async function freeBetsOverview() {
  const { rows } = await list<{ user_id: string; amount: number; status: string; min_odds: number; expires_at: string; source: string; note: string | null; created_at: string }>("free_bets", [Q.desc("created_at"), Q.limit(50)]);
  const users = await getMany<{ name: string; email: string }>("users", rows.map((r) => r.user_id));
  const now = Date.now();
  return rows.map((r) => ({
    id: r.$id,
    member: users.get(r.user_id)?.name ?? "Unknown",
    email: users.get(r.user_id)?.email ?? "",
    amount: r.amount / K,
    minOdds: (r.min_odds / 100).toFixed(2),
    status: r.status === "available" && new Date(r.expires_at).getTime() <= now ? "expired" : r.status,
    source: r.source,
    note: r.note ?? "",
    expires: formatDateTime(r.expires_at),
    when: formatDateTime(r.created_at),
  }));
}
