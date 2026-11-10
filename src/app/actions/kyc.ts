"use server";

import { revalidatePath } from "next/cache";
import { rewardReferrerIfEligible } from "@/server/referrals";
import { first, get, isConflict, newId, nowIso, op, Q, transact, withLock, type Op } from "@/server/appwrite";
import { idFingerprint } from "@/server/secrets";
import { AUTO_ID_TYPES, checkIdentity } from "@/server/idcheck";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { kycOf } from "@/server/queries/dashboard";
import { idNumberProblem, MARKETS } from "@/lib/regions";
import { memberMarket } from "@/server/localmoney";

export type KycState = { error?: string; success?: string } | undefined;


/** Age in whole years on a date, from a YYYY-MM-DD date of birth. */
function ageOn(dob: string, now = new Date()): number {
  const [y, m, d] = dob.split("-").map(Number) as [number, number, number];
  const today = new Date(now.getTime() + 3_600_000); // Nigeria time
  let age = today.getUTCFullYear() - y;
  if (today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d)) age -= 1;
  return age;
}

/**
 * User submits identity details. Only the last 4 characters of the ID number are stored, plus (when SECRETS_KEY is set) a keyed
 * fingerprint that lets us refuse an ID already used on another account without keeping the number.
 */
export async function submitKyc(_prev: KycState, form: FormData): Promise<KycState> {
  const user = await requireUser();
  const idType = String(form.get("idType") ?? "");
  const idNumber = String(form.get("idNumber") ?? "").replace(/\s/g, "");
  // The ID documents accepted in the member's own country (Nigeria, Ghana, Kenya).
  const market = await memberMarket(user.id);
  if (!MARKETS[market].ids.includes(idType)) return { error: "Choose an ID type." };
  if (!/^[A-Za-z0-9-]{6,20}$/.test(idNumber)) return { error: "Enter a valid ID number (6–20 letters or digits)." };
  const idProblem = idNumberProblem(idType, idNumber);
  if (idProblem) return { error: idProblem };
  const dob = String(form.get("dob") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(new Date(`${dob}T00:00:00Z`).getTime())) return { error: "Enter your date of birth." };
  const age = ageOn(dob);
  if (age > 120) return { error: "Check your date of birth." };
  if (age < 18) return { error: "You must be 18 or older to bet with Wealthora Bet. We can't verify this account." };
  if (form.get("consent") !== "on") return { error: "Please confirm the details are yours and accurate." };
  const idHash = idFingerprint(idType, idNumber.replace(/-/g, ""));

  return withLock(`kyc:${user.id}`, async (): Promise<KycState> => {
    const current = (await kycOf(user.id)).status;
    if (current === "pending") return { error: "Your verification is already under review." };
    if (current === "verified") return { error: "You're already verified." };

    // One account per person: the same ID can't verify a second account.
    if (idHash) {
      const other = await first<{ user_id: string }>("kyc_submissions", [Q.equal("id_hash", idHash), Q.notEqual("user_id", user.id), Q.equal("status", ["pending", "verified"])]);
      if (other) {
        await transact([
          op.create("fraud_flags", newId(), { user_id: user.id, kind: "duplicate_id", detail: `Tried to verify with an ID (${idType} ending ${idNumber.slice(-4)}) already used by account ${other.user_id}`, status: "open", created_at: nowIso() }),
          auditOp({ actor: user, action: "KYC refused: ID already used on another account", target: other.user_id, ip: await clientIp() }),
        ]);
        return { error: "This ID is already linked to another Wealthora Bet account. Each person can have one account. If that isn't you, contact support." };
      }
    }

    // NIN / BVN (Korapay, Dojah or Smile ID), the Ghana Card and the Kenyan National ID (Smile ID) are checked against the national records straight away. Only a match on both name and
    // date of birth is approved automatically; anything else waits for a KYC admin, with the reason.
    const check = AUTO_ID_TYPES.includes(idType) ? await checkIdentity(idType, idNumber, user.name, dob) : null;
    const auto = check?.result === "match";
    const id = newId();
    const now = nowIso();
    await transact([
      op.create("kyc_submissions", id, {
        user_id: user.id, status: auto ? "verified" : "pending", level: 1, id_type: idType, id_last4: idNumber.slice(-4), id_hash: idHash, dob, created_at: now,
        auto_check: check && check.result !== "unavailable" ? check.detail.slice(0, 200) : null,
        ...(auto ? { reason: "Matched automatically against national records", reviewed_by: "auto:idcheck", reviewed_at: now } : {}),
      }),
      ...(auto ? [op.create("notifications", newId(), { user_id: user.id, title: "You're verified", body: "Your identity matched the national records. KYC Level 1 approved: withdrawals are now unlocked.", read_at: null, created_at: now })] : []),
      auditOp({ actor: user, action: auto ? `submitted KYC: ${idType} matched automatically` : `submitted KYC${check && check.result !== "unavailable" ? ` · automatic check: ${check.detail}` : ""}`, target: id, ip: await clientIp() }),
    ]);
    if (auto) {
      await rewardReferrerIfEligible(user.id);
      revalidatePath("/dashboard", "layout");
      return { success: "You're verified. Your details matched the national records, so withdrawals are unlocked." };
    }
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
        ? { title: "You're verified", body: `KYC Level ${level} approved. Withdrawals are now unlocked.` }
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
