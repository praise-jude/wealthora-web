"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { normalizePhone } from "@/lib/phone";
import { sendSmsDetailed } from "@/server/sms";
import { sendMailDetailed } from "@/server/mail";
import { setTelegramWebhook } from "@/server/telegram";
import { postTipsToTelegram } from "@/server/tipsposter";

export type TelegramState = { error?: string; success?: string } | undefined;

/** Register this site's webhook URL with Telegram. Super admin only; the URL is built from the address the admin is using. */
export async function activateTelegramWebhook(): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (!host || host.startsWith("localhost")) return { error: "Open the admin from your live website address (not localhost) so Telegram can reach it." };
  const url = `https://${host}/api/webhooks/telegram`;
  const r = await setTelegramWebhook(url);
  await audit({ actor: admin, action: r.ok ? `activated the Telegram webhook (${url})` : `tried to activate the Telegram webhook: ${r.message}`, ip: await clientIp() });
  revalidatePath("/admin/system-health");
  return r.ok ? { success: `Webhook activated: ${url}` } : { error: r.message };
}

/** Send one test text message so the owner can see SMS alerts work (it uses a little SMS credit). Super admin only. */
export async function postTipsNowAction(): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const r = await postTipsToTelegram(Date.now(), true);
  await audit({ actor: admin, action: `posted AI tips to the Telegram channel: ${r.join(", ") || "nothing"}`.slice(0, 300), ip: await clientIp() }).catch(() => {});
  if (r.includes("tips")) return { success: "Today's tips are posted in your channel. Open Telegram to see them." };
  return { error: r.length ? r.filter((x) => x !== "results").join(". ") : "Nothing posted: check that TELEGRAM_TIPS_CHAT is set and AI Tips are switched on." };
}

export async function sendTestEmail(_prev: TelegramState, form: FormData): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const to = String(form.get("to") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || to.length > 254) return { error: "Enter an email address." };
  const r = await sendMailDetailed({
    to, subject: "Wealthora Bet: test email",
    text: "This is a test email from Wealthora Bet. Email is working: password resets, email confirmation and alerts can be sent.",
    html: "<p>This is a test email from <strong>Wealthora Bet</strong>.</p><p>Email is working: password resets, email confirmation and alerts can be sent.</p>",
  });
  await audit({ actor: admin, action: r.ok ? "sent a test email" : `test email failed: ${r.detail}`.slice(0, 300), ip: await clientIp() });
  return r.ok ? { success: `Sent to ${to}. Check the inbox (and spam). The mail server said: ${r.detail}` } : { error: r.detail };
}

export async function sendTestSms(_prev: TelegramState, form: FormData): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  if (!phone) return { error: "Enter a valid phone number, for example 0805 377 4667." };
  const r = await sendSmsDetailed(phone, "Wealthora Bet: this is a test message. SMS alerts are working.");
  await audit({ actor: admin, action: r.ok ? `sent a test SMS to ${phone.slice(0, 7)}…` : `test SMS failed: ${r.detail}`.slice(0, 300), ip: await clientIp() });
  return r.ok ? { success: `Sent to ${phone}. It should arrive within a minute. Termii said: ${r.detail}` } : { error: r.detail };
}
