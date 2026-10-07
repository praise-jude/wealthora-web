"use server";

import { auditOp } from "@/server/audit";
import { transact } from "@/server/appwrite";
import { clientIp, requireUser } from "@/server/auth";
import { setUssdPin } from "@/server/ussd";

export type UssdState = { error?: string; success?: string } | undefined;

export async function setUssdPinAction(_prev: UssdState, form: FormData): Promise<UssdState> {
  const user = await requireUser();
  const pin = String(form.get("pin") ?? "");
  if (pin !== String(form.get("pin2") ?? "")) return { error: "The two PINs don't match." };
  const r = await setUssdPin(user.id, pin);
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: user, action: "set a USSD PIN", ip: await clientIp() })]);
  return { success: "USSD PIN saved." };
}
