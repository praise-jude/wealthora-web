"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { transact } from "@/server/appwrite";
import { ID_KINDS, type IdKind, runIdCheck } from "@/server/idservice";

export type IdVerifyState = { error?: string; success?: string; reportId?: string } | undefined;

/** A member runs one paid ID check (Bills → ID Verification). Consent is required: they own the ID or have the owner's permission. */
export async function verifyId(_prev: IdVerifyState, form: FormData): Promise<IdVerifyState> {
  const user = await requireUser();
  const kind = String(form.get("kind") ?? "") as IdKind;
  if (!(kind in ID_KINDS)) return { error: "Choose what to verify." };
  if (form.get("consent") !== "on") return { error: "Please confirm the ID is yours, or that its owner has agreed to this check." };
  const r = await runIdCheck(user.id, kind, String(form.get("number") ?? ""), String(form.get("companyType") ?? ""));
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: user, action: `ran a paid ${ID_KINDS[kind].label} check`, target: r.id, ip: await clientIp() })]).catch(() => {});
  revalidatePath("/dashboard/verify-id");
  return { success: r.message, reportId: r.id };
}
