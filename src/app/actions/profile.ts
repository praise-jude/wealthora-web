"use server";

import { revalidatePath } from "next/cache";
import { normalizePhone } from "@/lib/phone";
import { first, op, Q, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, refreshCurrentUser, requireUser } from "@/server/auth";

export type PhoneState = { error?: string; success?: string } | undefined;

/** Add or change the signed-in member's phone number. One number per account. */
export async function updatePhone(_prev: PhoneState, form: FormData): Promise<PhoneState> {
  const user = await requireUser();
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  if (!phone) return { error: "Enter a valid phone number. Nigerian numbers like 0801 234 5678 work as they are; otherwise start with + and your country code." };
  const taken = await first<{ phone: string }>("users", [Q.equal("phone", phone)]);
  if (taken && taken.$id !== user.id) return { error: "That phone number is already used by another account." };
  await transact([op.update("users", user.id, { phone }), auditOp({ actor: user, action: "updated phone number", target: user.id, ip: await clientIp() })]);
  await refreshCurrentUser();
  revalidatePath("/dashboard/profile");
  return { success: "Phone number saved." };
}
