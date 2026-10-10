"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { buyPlan, createKey, requestBills, revokeKey, setBillsAccess } from "@/server/apiplatform";
import { create, newId, nowIso } from "@/server/appwrite";
import { getSettings } from "@/server/settings";
import { notifyAdmins } from "@/server/telegram";

type R = { ok: true; message: string; key?: string } | { ok: false; error: string };

export async function createKeyAction(name: string): Promise<R> {
  const user = await requireUser();
  const r = await createKey(user.id, String(name ?? ""));
  if (!r.ok) return r;
  await audit({ actor: user, action: "created a developer API key", ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/developer");
  return { ok: true, message: "Key created. Copy it now: it won't be shown again.", key: r.key };
}

export async function revokeKeyAction(id: string): Promise<R> {
  const user = await requireUser();
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(id)) || !(await revokeKey(user.id, id))) return { ok: false, error: "That key wasn't found." };
  revalidatePath("/dashboard/developer");
  return { ok: true, message: "Key revoked. Apps using it stop working at once." };
}

export async function buyPlanAction(plan: string): Promise<R> {
  const user = await requireUser();
  const r = await buyPlan(user.id, String(plan), (await getSettings()).apiSales);
  if (r.ok) await audit({ actor: user, action: `bought the ${plan} developer API plan`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/developer");
  return r;
}

export async function requestBillsAction(company: string): Promise<R> {
  const user = await requireUser();
  const r = await requestBills(user.id, String(company ?? ""));
  if (r.ok) await notifyAdmins("Bills API request", `${user.name} (${user.email}) asks for bills API access for "${String(company).slice(0, 80)}". Review it in Admin → Developer API.`).catch(() => {});
  revalidatePath("/dashboard/developer");
  return r;
}

export async function setBillsAccessAction(userId: string, on: boolean, maxNaira: number, dailyNaira: number): Promise<R> {
  const admin = await requireAdmin("users.manage");
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(userId))) return { ok: false, error: "Unknown account." };
  const max = Math.round(Number(maxNaira) * 100), daily = Math.round(Number(dailyNaira) * 100);
  if (on && (!(max >= 100_00) || !(daily >= max) || daily > 100_000_000_00)) return { ok: false, error: "Set a per-payment limit (₦100 or more) and a daily limit at least that big." };
  await setBillsAccess(userId, Boolean(on), max || 50_000_00, daily || 500_000_00);
  await audit({ actor: admin, action: `${on ? "approved" : "switched off"} bills API access${on ? ` (max ₦${maxNaira}, daily ₦${dailyNaira})` : ""}`, target: userId, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/developer");
  return { ok: true, message: on ? "Bills API access approved." : "Bills API access switched off." };
}

export async function revokeKeyAdminAction(id: string): Promise<R> {
  const admin = await requireAdmin("users.manage");
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(id)) || !(await revokeKey("", id, true))) return { ok: false, error: "That key wasn't found." };
  await audit({ actor: admin, action: "revoked a developer API key", target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/developer");
  return { ok: true, message: "Key revoked." };
}

/** "Games for partners" enquiry from another operator (public form). */
export async function partnerLeadAction(form: { company: string; name: string; email: string; country: string; licence: string; message: string }): Promise<R> {
  const company = String(form.company ?? "").trim().slice(0, 100), name = String(form.name ?? "").trim().slice(0, 80), email = String(form.email ?? "").trim().slice(0, 254);
  if (company.length < 2 || name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Fill in your company, name and a valid email." };
  await create("partner_leads", newId(), { company, name, email, country: String(form.country ?? "").slice(0, 60) || null, licence: String(form.licence ?? "").slice(0, 120) || null, message: String(form.message ?? "").slice(0, 2000) || null, created_at: nowIso() });
  await notifyAdmins("New games partner enquiry", `${company} · ${name} <${email}>${form.licence ? ` · licence: ${String(form.licence).slice(0, 80)}` : ""}`).catch(() => {});
  return { ok: true, message: "Thank you! Our partnerships team will email you within 2 working days." };
}
