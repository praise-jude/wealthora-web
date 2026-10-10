"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { claimAirtime, grantAirtimeByEmail, type ClaimResult } from "@/server/airtime";
import { getSettings } from "@/server/settings";

export async function claimAirtimeAction(id: string, network: string, phone: string): Promise<ClaimResult> {
  const user = await requireUser();
  if (!/^[A-Za-z0-9]{1,80}$/.test(String(id))) return { ok: false, error: "That reward wasn't found." };
  const cfg = await getSettings();
  const r = await claimAirtime(user.id, id, String(network), String(phone), Math.round(cfg.airtimeDaily * 100));
  revalidatePath("/dashboard/rewards");
  return r;
}

export type GrantState = { error?: string; success?: string } | undefined;
export async function grantAirtimeAction(_prev: GrantState, form: FormData): Promise<GrantState> {
  const admin = await requireAdmin("rewards.manage");
  const amount = Math.round(Number(String(form.get("amount") ?? "").replace(/[,\s₦]/g, "")) * 100);
  const email = String(form.get("email") ?? "");
  const r = await grantAirtimeByEmail(email, amount, String(form.get("reason") ?? "").trim(), admin.id);
  if (!r.ok) return { error: r.error };
  await audit({ actor: admin, action: `gave ₦${amount / 100} airtime reward to ${email}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/rewards");
  return { success: r.message };
}
