"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { normalizePhone } from "@/lib/phone";
import { sendSmsDetailed } from "@/server/sms";
import { sendMailDetailed } from "@/server/mail";
import { sendTelegram, setTelegramWebhook } from "@/server/telegram";
import { postTipsToTelegram } from "@/server/tipsposter";
import { lockProChannel, newProConnectCode, proChatId, removeExpiredPro } from "@/server/prochannel";
import { sendWhatsAppAlert, waNumber } from "@/server/whatsapp";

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
  const posted = [r.includes("tips") && "your tips channel", r.includes("pro tips") && "the Pro channel"].filter(Boolean);
  const problems = r.filter((x) => x !== "results" && x !== "tips" && x !== "pro tips");
  if (posted.length) return { success: `Today's tips are posted in ${posted.join(" and ")}. Open Telegram to see them.${problems.length ? ` (${problems.join(". ")})` : ""}` };
  return { error: problems.length ? problems.join(". ") : "Nothing posted: check that TELEGRAM_TIPS_CHAT is set and AI Tips are switched on." };
}

/** Connect the AI Tips Pro channel: a fresh 6-digit code to post in it, and the webhook re-registered so the bot hears channel posts. */
export async function proConnectCodeAction(): Promise<TelegramState & { code?: string }> {
  const admin = await requireAdmin("settings.manage");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (!host || host.startsWith("localhost")) return { error: "Open the admin from your live website address so Telegram can reach it." };
  const hook = await setTelegramWebhook(`https://${host}/api/webhooks/telegram`);
  if (!hook.ok) return { error: hook.message };
  const code = await newProConnectCode();
  await audit({ actor: admin, action: "made an AI Tips Pro channel connect code", ip: await clientIp() }).catch(() => {});
  return { success: "Code ready", code };
}

export async function proTestPostAction(): Promise<TelegramState> {
  await requireAdmin("settings.manage");
  const chat = await proChatId();
  if (!chat) return { error: "No Pro channel is connected yet." };
  return (await sendTelegram(chat, "👋 Test from Wealthora Bet: the bot can post in the AI Tips Pro channel."))
    ? { success: "Posted. Open the channel in Telegram to see it." }
    : { error: "Telegram refused the post. Check the bot is still an admin of the channel with permission to post." };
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

/** Send one test admin alert on WhatsApp (WhatsApp Cloud API), showing exactly what Meta replied when it fails. Super admin only. */
export async function sendTestWhatsApp(_prev: TelegramState, form: FormData): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const phone = waNumber(String(form.get("phone") ?? ""));
  if (!phone) return { error: "Enter a valid phone number, for example +2348053774667." };
  const r = await sendWhatsAppAlert(phone, "Test alert", "WhatsApp admin alerts are working.");
  await audit({ actor: admin, action: r.ok ? `sent a test WhatsApp alert to +${phone.slice(0, 6)}…` : `test WhatsApp alert failed: ${r.error}`.slice(0, 300), ip: await clientIp() });
  if (r.ok) return { success: `Meta accepted it for +${phone}. It should arrive within a minute.${process.env.WHATSAPP_ALERT_TEMPLATE ? "" : " Without an alert template it only arrives if this number messaged your WhatsApp business number in the last 24 hours."}` };
  return { error: /131047|re-engage|24 hours/i.test(r.error) ? `${r.error}. This number hasn't messaged your WhatsApp business number in the last 24 hours: send it any message (e.g. "hi") and try again, or set up an alert template (WHATSAPP_ALERT_TEMPLATE).` : r.error };
}

/**
 * Lock the Pro channel: switch on join requests in the webhook, cancel the old shared invite link, and from now on let people in
 * only through their own personal link. Super admin only.
 */
export async function lockProChannelAction(): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (!host || host.startsWith("localhost")) return { error: "Open the admin from your live website address (not localhost)." };
  // The webhook must receive join requests, so it is registered again with them included.
  const hook = await setTelegramWebhook(`https://${host}/api/webhooks/telegram`);
  if (!hook.ok) return { error: `Couldn't update the Telegram webhook: ${hook.message}` };
  const r = await lockProChannel();
  await audit({ actor: admin, action: r.ok ? "locked the AI Tips Pro channel (old shared link cancelled; personal links only)" : `tried to lock the Pro channel: ${r.error}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/system-health");
  return r.ok ? { success: "Locked. The old shared link no longer works; Pro members now join with their own link from the AI Tips Pro page." } : { error: r.error };
}

/** Remove everyone whose Pro has ended from the Pro channel now (it also runs by itself every day). */
export async function removeExpiredProAction(): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const r = await removeExpiredPro();
  await audit({ actor: admin, action: `removed ${r.removed} expired member(s) from the Pro channel${r.failed ? ` (${r.failed} failed: ${r.error})` : ""}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/system-health");
  if (r.failed && !r.removed) return { error: `Telegram refused: ${r.error}. Give the bot the right to remove subscribers in the channel.` };
  return { success: r.removed ? `Removed ${r.removed} member${r.removed === 1 ? "" : "s"} whose Pro had ended.${r.failed ? ` ${r.failed} couldn't be removed (${r.error}).` : ""}` : "Nobody to remove: everyone in the channel has Pro." };
}
