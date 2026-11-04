import "server-only";
import { listAll, Q } from "./appwrite";
import type { KycStatus } from "@/lib/types";

export type Member = { $id: string; name: string; email: string; created_at?: string };

/** Active members (not admins, not disabled). */
async function activeMembers(): Promise<Member[]> {
  const rows = await listAll<Member & { disabled: boolean | null }>("users", [Q.equal("role", "user"), Q.select(["name", "email", "disabled", "created_at"])]);
  return rows.filter((m) => !m.disabled);
}

/**
 * Members who still have to act on KYC: never sent it, were rejected, or were asked for more. Those waiting for review
 * (pending) and the verified are left out, so nobody is reminded about something they've already done.
 */
export async function kycUnfinished(): Promise<Member[]> {
  const [members, subs] = await Promise.all([
    activeMembers(),
    listAll<{ user_id: string; status: KycStatus; created_at: string }>("kyc_submissions", [Q.select(["user_id", "status", "created_at"])]),
  ]);
  const latest = new Map<string, { status: KycStatus; created_at: string }>();
  for (const s of subs) if (!latest.has(s.user_id) || latest.get(s.user_id)!.created_at < s.created_at) latest.set(s.user_id, s);
  return members.filter((m) => ["not_started", "rejected", "additional_info"].includes(latest.get(m.$id)?.status ?? "not_started"));
}

export { activeMembers };
