import "server-only";
import { formatDateTime } from "@/lib/format";
import type { KycStatus } from "@/lib/types";
import { get, getMany, list, listAll, Q } from "../appwrite";
import type { Role } from "../rbac";

const K = 100;

export type UserRow = {
  email: string;
  name: string;
  role: Role;
  referral_code: string;
  referred_by: string | null;
  phone?: string | null;
  disabled: boolean | null;
  created_at: string;
  totp_on?: boolean | null;
  agent?: boolean | null;
  agent_bps?: number | null;
};

export type MemberFilter = "all" | "members" | "admins" | "suspended";

export type MemberListItem = {
  id: string;
  number: string;
  name: string;
  email: string;
  role: Role;
  kyc: KycStatus;
  suspended: boolean;
  createdAt: string;
};

/** Members and admins, newest first. `q` matches name, email or referral code. */
export async function listMembers(opts: { q?: string; filter?: MemberFilter; limit?: number }): Promise<{ total: number; items: MemberListItem[] }> {
  const queries = [];
  const q = (opts.q ?? "").trim().slice(0, 60);
  if (q.length >= 2) {
    // Numbers are stored as +2348031234567, so a search typed as 0803... must match on the part after the leading 0.
    const digits = q.replace(/[^0-9]/g, "");
    const phoneTerm = digits.length >= 4 ? digits.replace(/^0+/, "") : q;
    queries.push(Q.or([Q.contains("name", q), Q.contains("email", q), Q.contains("referral_code", q), Q.contains("phone", phoneTerm)]));
  }
  if (opts.filter === "members") queries.push(Q.equal("role", "user"));
  if (opts.filter === "admins") queries.push(Q.notEqual("role", "user"));
  if (opts.filter === "suspended") queries.push(Q.equal("disabled", true));
  const { rows, total } = await list<UserRow>("users", [...queries, Q.desc("created_at"), Q.limit(opts.limit ?? 50)]);

  const ids = rows.map((r) => r.$id);
  const kycRows = ids.length
    ? await list<{ user_id: string; status: KycStatus; created_at: string }>("kyc_submissions", [Q.equal("user_id", ids.slice(0, 100)), Q.desc("created_at"), Q.limit(500), Q.select(["user_id", "status", "created_at"])])
    : { rows: [] };
  const latest = new Map<string, KycStatus>();
  for (const k of kycRows.rows) if (!latest.has(k.user_id)) latest.set(k.user_id, k.status);

  return {
    total,
    items: rows.map((r) => ({
      id: r.$id,
      number: r.$sequence,
      name: r.name,
      email: r.email,
      role: r.role,
      kyc: latest.get(r.$id) ?? "not_started",
      suspended: !!r.disabled,
      createdAt: formatDateTime(r.created_at),
    })),
  };
}

export type MemberDetail = {
  id: string;
  number: string;
  name: string;
  email: string;
  role: Role;
  referralCode: string;
  phone: string | null;
  referredBy: string | null;
  suspended: boolean;
  twoStep: boolean;
  /** A time-out or self-exclusion the member started, while it is running. */
  onBreak: { kind: "timeout" | "exclusion"; until: string } | null;
  /** Commission rate in basis points when this member is an agent, otherwise null. */
  agentBps: number | null;
  createdAt: string;
  kyc: { status: KycStatus; level: number; reason: string | null };
  balances: { funding: number; reward: number; rewardPending: number };
  activeSessions: number;
  recent: { id: string; ref: string; description: string; amount: number; wallet: string; status: string; date: string }[];
  counts: { withdrawals: number; readsRewarded: number; referrals: number };
};

export async function memberDetail(id: string): Promise<MemberDetail | null> {
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id)) return null;
  const u = await get<UserRow>("users", id);
  if (!u) return null;
  const [kyc, ledger, sessions, wds, reads, referred] = await Promise.all([
    list<{ status: KycStatus; level: number | null; reason: string | null }>("kyc_submissions", [Q.equal("user_id", id), Q.desc("created_at"), Q.limit(1)]),
    listAll<{ wallet: string; amount: number; status: string; ref: string; description: string; created_at: string }>("ledger_entries", [Q.equal("user_id", id)]),
    list("sessions", [Q.equal("user_id", id), Q.gt("expires_at", new Date().toISOString()), Q.limit(1), Q.select([])]),
    list("withdrawals", [Q.equal("user_id", id), Q.limit(1), Q.select([])]),
    list("article_reads", [Q.equal("user_id", id), Q.equal("rewarded", true), Q.limit(1), Q.select([])]),
    list("users", [Q.equal("referred_by", id), Q.limit(1), Q.select([])]),
  ]);
  const funding = ledger.filter((r) => r.wallet === "funding" && (r.status === "completed" || (r.amount < 0 && (r.status === "pending" || r.status === "processing")))).reduce((s, r) => s + r.amount, 0);
  const reward = ledger.filter((r) => r.wallet === "reward" && r.status === "completed").reduce((s, r) => s + r.amount, 0);
  const rewardPending = ledger.filter((r) => r.wallet === "reward" && r.amount > 0 && (r.status === "pending" || r.status === "processing")).reduce((s, r) => s + r.amount, 0);
  const referrer = u.referred_by ? await getMany<{ name: string }>("users", [u.referred_by]) : new Map();
  const k = kyc.rows[0];
  const rg = await get<{ exclude_until: string | null; exclude_kind: string | null }>("rg_limits", id);
  const onBreak = rg?.exclude_until && new Date(rg.exclude_until).getTime() > Date.now() ? { kind: rg.exclude_kind === "exclusion" ? ("exclusion" as const) : ("timeout" as const), until: formatDateTime(rg.exclude_until) } : null;
  return {
    id: u.$id,
    number: u.$sequence,
    name: u.name,
    email: u.email,
    role: u.role,
    referralCode: u.referral_code,
    phone: u.phone ?? null,
    referredBy: u.referred_by ? ((referrer.get(u.referred_by) as { name: string } | undefined)?.name ?? "Unknown") : null,
    suspended: !!u.disabled,
    twoStep: !!u.totp_on,
    onBreak,
    agentBps: u.agent ? (u.agent_bps ?? 0) : null,
    createdAt: formatDateTime(u.created_at),
    kyc: k ? { status: k.status, level: k.level ?? 1, reason: k.reason } : { status: "not_started", level: 0, reason: null },
    balances: { funding: funding / K, reward: reward / K, rewardPending: rewardPending / K },
    activeSessions: sessions.total,
    recent: [...ledger]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 10)
      .map((t) => ({ id: t.ref, ref: t.ref, description: t.description, amount: t.amount / K, wallet: t.wallet, status: t.status, date: formatDateTime(t.created_at) })),
    counts: { withdrawals: wds.total, readsRewarded: reads.total, referrals: referred.total },
  };
}

export async function listAdmins(): Promise<{ id: string; number: string; name: string; email: string; role: Role; suspended: boolean; createdAt: string }[]> {
  const rows = await listAll<UserRow>("users", [Q.notEqual("role", "user"), Q.asc("created_at")]);
  return rows.map((r) => ({ id: r.$id, number: r.$sequence, name: r.name, email: r.email, role: r.role, suspended: !!r.disabled, createdAt: formatDateTime(r.created_at) }));
}
