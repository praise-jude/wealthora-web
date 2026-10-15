"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { buyPlan, buyProductPlan, createKey, onSaleProducts, requestBills, revokeKey, setBillsAccess, setMessagingAccess, setOnSale } from "@/server/apiplatform";
import { API_PRODUCTS, type ProductKey } from "@/lib/api";
import { savePartners } from "@/server/partners";
import { newConnectCode, removeChannel, setBranding } from "@/server/tgbot";
import { create, newId, nowIso } from "@/server/appwrite";
import { clearSettingsCache } from "@/server/settings";
import { getSettings } from "@/server/settings";
import { notifyAdmins } from "@/server/telegram";

type R = { ok: true; message: string; key?: string } | { ok: false; error: string };

export async function createKeyAction(name: string, test = false): Promise<R> {
  const user = await requireUser();
  const r = await createKey(user.id, String(name ?? ""), Boolean(test));
  if (!r.ok) return r;
  await audit({ actor: user, action: `created a developer API ${test ? "sandbox " : ""}key`, ip: await clientIp() }).catch(() => {});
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

/** Buy or extend any product's plan (AI Tips, Analytics, AI Chat, Markets, Sports). */
export async function buyProductPlanAction(plan: string): Promise<R> {
  const user = await requireUser();
  const r = await buyProductPlan(user.id, String(plan), await onSaleProducts((await getSettings()).apiSales));
  if (r.ok) await audit({ actor: user, action: `bought the ${plan} developer API plan`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/developer");
  return r;
}

/** Ask for Messaging API (SMS) access: same business check as bills. */
export async function requestMessagingAction(company: string, use: string): Promise<R> {
  const user = await requireUser();
  const r = await requestBills(user.id, String(company ?? ""));
  if (r.ok) await notifyAdmins("Messaging API request", `${user.name} (${user.email}) asks to send SMS through the API for "${String(company).slice(0, 80)}". Use: ${String(use ?? "").slice(0, 200) || "not given"}. Review it in Admin → Developer API.`).catch(() => {});
  revalidatePath("/dashboard/developer");
  return r.ok ? { ok: true, message: "Request sent. We'll check your business and switch messaging on; you'll get a notification." } : r;
}

export async function setMessagingAccessAction(userId: string, on: boolean, dailyPages: number): Promise<R> {
  const admin = await requireAdmin("users.manage");
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(userId))) return { ok: false, error: "Unknown account." };
  const daily = Math.round(Number(dailyPages));
  if (on && !(daily >= 1 && daily <= 1_000_000)) return { ok: false, error: "Set a daily SMS page limit (1 to 1,000,000)." };
  await setMessagingAccess(userId, Boolean(on), daily || 500);
  await audit({ actor: admin, action: `${on ? "approved" : "switched off"} Messaging API access${on ? ` (${daily} pages a day)` : ""}`, target: userId, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/developer");
  return { ok: true, message: on ? "Messaging API access approved." : "Messaging API access switched off." };
}

/** Admin: which API products are on sale. Super admin (settings.manage). */
export async function setOnSaleAction(keys: string[]): Promise<R> {
  const admin = await requireAdmin("settings.manage");
  const list = keys.filter((k): k is ProductKey => API_PRODUCTS.some((p) => p.key === k));
  await setOnSale(list);
  clearSettingsCache();
  await audit({ actor: admin, action: `set the API products on sale: ${list.join(", ") || "none"}` , ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/developer");
  revalidatePath("/developers");
  return { ok: true, message: list.length ? `On sale: ${list.map((k) => API_PRODUCTS.find((p) => p.key === k)!.name).join(", ")}.` : "No API product is on sale now." };
}

/** Admin: the payments / identity partner links shown on /developers (one per line: Name | link | what it is). */
export async function savePartnersAction(text: string): Promise<R> {
  const admin = await requireAdmin("settings.manage");
  const r = await savePartners(String(text ?? ""));
  if (!r.ok) return r;
  await audit({ actor: admin, action: "updated the API partner links", ip: await clientIp() }).catch(() => {});
  revalidatePath("/developers");
  revalidatePath("/admin/developer");
  return { ok: true, message: `Saved ${r.count} partner link${r.count === 1 ? "" : "s"}.` };
}

/** Tipster Telegram Bot: a connect code to post as "/connect CODE" in the customer's channel. */
export async function botConnectCodeAction(): Promise<{ ok: true; message: string; key?: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const r = await newConnectCode(user.id);
  return r.ok ? { ok: true, message: `Post /connect ${r.code} in your channel (works for 30 minutes).`, key: r.code } : r;
}

export async function botBrandingAction(id: string, brand: string, footer: string): Promise<R> {
  const user = await requireUser();
  if (!(await setBranding(user.id, String(id).slice(0, 30), String(brand ?? ""), String(footer ?? "")))) return { ok: false, error: "That channel wasn't found." };
  revalidatePath("/dashboard/developer");
  return { ok: true, message: "Saved. The next posts use your name and sign-off." };
}

export async function botRemoveAction(id: string): Promise<R> {
  const user = await requireUser();
  if (!(await removeChannel(user.id, String(id).slice(0, 30)))) return { ok: false, error: "That channel wasn't found." };
  revalidatePath("/dashboard/developer");
  return { ok: true, message: "Channel removed: the bot stops posting there. Remove the bot from the channel's admins too." };
}
