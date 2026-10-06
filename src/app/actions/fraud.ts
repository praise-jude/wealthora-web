"use server";

import { revalidatePath } from "next/cache";
import { get, newId, nowIso, op, Q, transact, listAll, bulkCreate } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { bettingSignals } from "@/server/fraudchecks";

export type FraudState = { error?: string; success?: string } | undefined;

/** Triage one alert: confirm it as real fraud, or dismiss it as a false alarm. A note is required and audit-logged. */
export async function reviewFlag(id: string, outcome: "confirmed" | "dismissed", _prev: FraudState, form: FormData): Promise<FraudState> {
  const admin = await requireAdmin("fraud.review");
  const note = String(form.get("note") ?? "").trim();
  if (note.length < 5 || note.length > 400) return { error: "Add a short note about what you found (5–400 characters)." };
  const flag = await get<{ kind: string; detail: string; status: string }>("fraud_flags", id).catch(() => null);
  if (!flag) return { error: "That alert no longer exists." };
  if (flag.status !== "open") return { error: "This alert was already reviewed." };
  const now = nowIso();
  await transact([
    op.update("fraud_flags", id, { status: outcome, note, reviewed_by: admin.id, reviewed_at: now }),
    auditOp({ actor: admin, action: `${outcome === "confirmed" ? "confirmed" : "dismissed"} fraud alert (${flag.kind}): ${flag.detail.slice(0, 120)}`, target: id, reason: note, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/fraud");
  return { success: outcome === "confirmed" ? "Marked as confirmed fraud. Consider suspending the account under Users." : "Dismissed." };
}

/**
 * Looks for accounts that share a sign-in address (3 or more accounts), for a referrer and the person they referred signing in
 * from the same address, and for betting patterns worth a look (very high win rates, winning live bets, money deposited and
 * withdrawn with little betting). These are signals to review, not proof (family, offices and mobile networks share addresses;
 * some members are simply good).
 */
export async function runFraudChecks(): Promise<FraudState> {
  const admin = await requireAdmin("fraud.review");
  const sessions = await listAll<{ user_id: string; ip: string | null }>("sessions", [Q.select(["user_id", "ip"])]);
  const byIp = new Map<string, Set<string>>();
  for (const s of sessions) if (s.ip && s.ip !== "unknown") (byIp.get(s.ip) ?? byIp.set(s.ip, new Set()).get(s.ip)!).add(s.user_id);

  const existing = new Set((await listAll<{ detail: string }>("fraud_flags", [Q.select(["detail"])])).map((f) => f.detail));
  const now = nowIso();
  const found: Record<string, unknown>[] = [];
  const mask = (ip: string) => ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)/, "$1.$2.$3.x").replace(/:[0-9a-f]*$/i, ":x");
  for (const [ip, users] of byIp) {
    if (users.size < 3) continue;
    const detail = `${users.size} accounts sign in from the same address (${mask(ip)})`;
    if (existing.has(detail)) continue;
    found.push({ $id: newId(), user_id: [...users][0], kind: "device", detail, status: "open", created_at: now });
  }

  const refd = await listAll<{ referred_by: string }>("users", [Q.isNotNull("referred_by"), Q.select(["referred_by"])]);
  for (const u of refd) {
    const a = [...byIp].find(([, set]) => set.has(u.$id) && set.has(u.referred_by));
    if (!a) continue;
    const detail = `A referrer and the person they referred sign in from the same address (${mask(a[0])})`;
    if (existing.has(detail)) continue;
    existing.add(detail);
    found.push({ $id: newId(), user_id: u.$id, kind: "self_referral", detail, status: "open", created_at: now });
  }

  // Betting and money patterns (real money). One open alert per member per kind, so re-running doesn't pile up copies.
  const openNow = new Set((await listAll<{ user_id: string | null; kind: string }>("fraud_flags", [Q.equal("status", "open"), Q.select(["user_id", "kind"])])).map((f) => `${f.user_id}:${f.kind}`));
  for (const s of await bettingSignals()) {
    if (openNow.has(`${s.userId}:${s.kind}`)) continue;
    found.push({ $id: newId(), user_id: s.userId, kind: s.kind, detail: s.detail.slice(0, 300), status: "open", created_at: now });
  }

  if (found.length) await bulkCreate("fraud_flags", found);
  await transact([auditOp({ actor: admin, action: `ran fraud checks · ${found.length} new alert${found.length === 1 ? "" : "s"}`, ip: await clientIp() })]);
  revalidatePath("/admin/fraud");
  return { success: found.length ? `${found.length} new alert${found.length === 1 ? "" : "s"} to review.` : "No new signals found." };
}
