import "server-only";
import { formatDayLabel } from "@/lib/format";
import { listAll, Q } from "../appwrite";

const K = 100;

export type ReferredPerson = { id: string; name: string; joined: string; verified: boolean; rewarded: boolean };

/** "Adaeze Okafor" -> "Adaeze O." so members never see each other's full names. */
const shortName = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : (p[0] ?? "Member");
};

export async function myReferrals(userId: string) {
  const people = await listAll<{ name: string; created_at: string }>("users", [Q.equal("referred_by", userId), Q.desc("created_at"), Q.select(["name", "created_at"])]);
  const ids = people.map((p) => p.$id);
  const [kyc, paid] = await Promise.all([
    ids.length ? listAll<{ user_id: string }>("kyc_submissions", [Q.equal("user_id", ids), Q.equal("status", "verified"), Q.select(["user_id"])]) : Promise.resolve([]),
    listAll<{ ref: string; amount: number }>("ledger_entries", [Q.equal("user_id", userId), Q.equal("kind", "referral"), Q.equal("status", "completed"), Q.select(["ref", "amount"])]),
  ]);
  const verified = new Set(kyc.map((k) => k.user_id));
  const rewardedRefs = new Set(paid.map((p) => p.ref));
  const now = new Date();
  const list: ReferredPerson[] = people.map((p) => ({
    id: p.$id,
    name: shortName(p.name),
    joined: formatDayLabel(p.created_at, now),
    verified: verified.has(p.$id),
    rewarded: rewardedRefs.has(`REF-${p.$id.slice(0, 8).toUpperCase()}`),
  }));
  return { list, joined: list.length, verified: list.filter((p) => p.verified).length, rewarded: list.filter((p) => p.rewarded).length, earned: paid.reduce((s, p) => s + p.amount, 0) / K };
}

export type RewardLine = { ref: string; description: string; amount: number; status: string; date: string; kind: string };

export async function myRewards(userId: string) {
  const rows = await listAll<{ ref: string; description: string; amount: number; status: string; kind: string; created_at: string }>("ledger_entries", [Q.equal("user_id", userId), Q.equal("wallet", "reward")]);
  const done = rows.filter((r) => r.status === "completed");
  const byKind = new Map<string, number>();
  for (const r of done) if (r.amount > 0) byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + r.amount);
  const now = new Date();
  const recent: RewardLine[] = [...rows]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 30)
    .map((r) => ({ ref: r.ref, description: r.description, amount: r.amount / K, status: r.status, date: formatDayLabel(r.created_at, now), kind: r.kind }));
  return {
    balance: done.reduce((s, r) => s + r.amount, 0) / K,
    pending: rows.filter((r) => (r.status === "pending" || r.status === "processing") && r.amount > 0).reduce((s, r) => s + r.amount, 0) / K,
    byKind: [...byKind].map(([kind, v]) => ({ kind, amount: v / K })).sort((a, b) => b.amount - a.amount),
    recent,
  };
}

