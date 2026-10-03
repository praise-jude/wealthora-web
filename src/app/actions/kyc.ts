"use server";

import { revalidatePath } from "next/cache";
import { alertAdmins } from "@/server/telegram";
import { rewardReferrerIfEligible } from "@/server/referrals";
import { get, isConflict, newId, nowIso, op, transact, withLock, type Op } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { kycOf } from "@/server/queries/dashboard";

export type KycState = { error?: string; success?: string } | undefined;

const ID_TYPES = ["NIN", "BVN", "International passport", "Driver's licence"];

/** User submits identity details. Only the last 4 characters of the ID number are stored. */
export async function submitKyc(_prev: KycState, form: FormData): Promise<KycState> {
  const user = await requireUser();
  const idType = String(form.get("idType") ?? "");
  const idNumber = String(form.get("idNumber") ?? "").replace(/\s/g, "");
  if (!ID_TYPES.includes(idType)) return { error: "Choose an ID type." };
  if (!/^[A-Za-z0-9]{6,20}$/.test(idNumber)) return { error: "Enter a valid ID number (6–20 letters or digits)." };
  if (form.get("consent") !== "on") return { error: "Please confirm the details are yours and accurate." };

  return withLock(`kyc:${user.id}`, async (): Promise<KycState> => {
    const current = (await kycOf(user.id)).status;
    if (current === "pending") return { error: "Your verification is already under review." };
    if (current === "verified") return { error: "You're already verified." };

    const id = newId();
    await transact([
      op.create("kyc_submissions", id, { user_id: user.id, status: "pending", level: 1, id_type: idType, id_last4: idNumber.slice(-4), created_at: nowIso() }),
      auditOp({ actor: user, action: "submitted KYC", target: id, ip: await clientIp() }),
    ]);
    alertAdmins("New identity verification to review");
    return { success: "Submitted. We'll review your verification, usually within 24 hours." };
  });
}

export type ReviewResult = { ok: true; message: string } | { ok: false; error: string };

/** KYC admin decision on a submission. Decision, user notification and audit entry commit together. */
export async function reviewKyc(form: FormData): Promise<ReviewResult> {
  const admin = await requireAdmin("kyc.review");
  const id = String(form.get("id") ?? "");
  const decision = String(form.get("decision") ?? "");
  const level = Number(form.get("level") ?? 1);
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^[a-zA-Z0-9]{1,36}$/.test(id) || !["verified", "rejected", "additional_info"].includes(decision)) return { ok: false, error: "Invalid request." };
  if (![1, 2].includes(level)) return { ok: false, error: "Invalid KYC level." };
  if (reason.length < 5) return { ok: false, error: "Give a reason of at least 5 characters. It is stored in the audit log." };
  const ip = await clientIp();

  return withLock(`kycrev:${id}`, async (): Promise<ReviewResult> => {
    const k = await get<{ user_id: string; status: string }>("kyc_submissions", id);
    if (!k) return { ok: false, error: "Submission not found." };
    if (k.status !== "pending") return { ok: false, error: "This submission was already reviewed." };
    if (k.user_id === admin.id) return { ok: false, error: "You can't review your own verification." };

    const now = nowIso();
    const msg =
      decision === "verified"
        ? { title: "You're verified", body: `KYC Level ${level} approved. Investing and withdrawals are now unlocked.` }
        : decision === "rejected"
          ? { title: "Verification not approved", body: `Reason: ${reason}. You can resubmit from your profile.` }
          : { title: "More information needed", body: reason };
    const verb = decision === "verified" ? `approved KYC Level ${level}` : decision === "rejected" ? "rejected KYC" : "requested more KYC information";
    const ops: Op[] = [
      op.update("kyc_submissions", id, { status: decision, level, reason, reviewed_by: admin.id, reviewed_at: now }),
      op.create("notifications", newId(), { user_id: k.user_id, title: msg.title, body: msg.body, read_at: null, created_at: now }),
      auditOp({ actor: admin, action: `${verb} for user ${k.user_id}`, target: id, reason, ip }, `kr${id}`),
    ];
    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This submission was just reviewed by someone else." };
      throw e;
    }
    if (decision === "verified") await rewardReferrerIfEligible(k.user_id);
    revalidatePath("/admin", "layout");
    return { ok: true, message: decision === "verified" ? "Verified" : decision === "rejected" ? "Rejected" : "Info requested" };
  });
}
