import { getCurrentUser } from "@/server/auth";
import { first, Q, ttl } from "@/server/appwrite";
import { kickFeed } from "@/server/feedRunner";
import { kickAutoRepair } from "@/server/autorepairRunner";
import { kickLive } from "@/server/liveRunner";
import { adminBadges } from "@/server/queries/admin";
import { isAdminRole } from "@/server/rbac";

export const dynamic = "force-dynamic";

/**
 * A tiny "has anything changed?" fingerprint. Pages poll it and refresh themselves only when it changes, so a member sees an
 * approved deposit or withdrawal without reloading, and an admin sees new requests arrive.
 */
export async function GET() {
  const user = await getCurrentUser();
  // Pages poll this while people use the site, so it also nudges the sports data feed (it only runs when a sync is due).
  kickFeed();
  // ...and auto-repair (at most every 10 minutes across all servers).
  kickAutoRepair();
  // ...and live scores and live odds (at most every 40 seconds).
  kickLive();
  if (!user) return Response.json({ v: "" }, { status: 401 });
  if (isAdminRole(user.role)) {
    const [badges, audit] = await Promise.all([adminBadges(), ttl("pulse:audit", 4_000, () => first<{ created_at: string }>("audit_log", [Q.desc("created_at")]))]);
    return Response.json({ v: `${JSON.stringify(badges)}|${audit?.created_at ?? ""}` }, { headers: { "Cache-Control": "no-store" } });
  }
  const [note, ledger, wd] = await Promise.all([
    first<{ created_at: string }>("notifications", [Q.equal("user_id", user.id), Q.desc("created_at")]),
    first<{ created_at: string }>("ledger_entries", [Q.equal("user_id", user.id), Q.desc("created_at")]),
    first<{ status: string; created_at: string }>("withdrawals", [Q.equal("user_id", user.id), Q.desc("created_at")]),
  ]);
  return Response.json({ v: `${note?.created_at ?? ""}|${ledger?.created_at ?? ""}|${wd?.status ?? ""}${wd?.created_at ?? ""}` }, { headers: { "Cache-Control": "no-store" } });
}
