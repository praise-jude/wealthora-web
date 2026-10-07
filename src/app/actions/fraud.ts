"use server";

import { revalidatePath } from "next/cache";
import { get, nowIso, op, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { scanFraud } from "@/server/fraudrun";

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
  const n = await scanFraud();
  await transact([auditOp({ actor: admin, action: `ran fraud checks · ${n} new alert${n === 1 ? "" : "s"}`, ip: await clientIp() })]);
  revalidatePath("/admin/fraud");
  return { success: n ? `${n} new alert${n === 1 ? "" : "s"} to review.` : "No new signals found." };
}
