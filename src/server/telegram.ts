import "server-only";
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";

/**
 * Telegram bot integration. All three values live only in the server environment:
 *   TELEGRAM_BOT_TOKEN       from @BotFather
 *   TELEGRAM_WEBHOOK_SECRET  any long random string; Telegram sends it back on every update so we know it is really Telegram
 *   TELEGRAM_ADMIN_CHAT_ID   the chat (or group / channel) that receives admin alerts; send /chatid to the bot to learn it
 * Nothing here ever throws into a payment or sign-up flow: alerts are best-effort.
 */
const api = (method: string) => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export const telegramConfigured = () => Boolean(process.env.TELEGRAM_BOT_TOKEN);
export const telegramReady = () => telegramConfigured() && Boolean(process.env.TELEGRAM_WEBHOOK_SECRET);

/** Timing-safe check of the secret header Telegram attaches to webhook calls. */
export function validTelegramSecret(header: string | null): boolean {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!want || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export async function sendTelegram(chatId: string | number, text: string): Promise<boolean> {
  if (!telegramConfigured()) return false;
  try {
    const res = await fetch(api("sendMessage"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true }),
      signal: AbortSignal.timeout(8_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Alert the admin chat. Safe to call anywhere; does nothing until Telegram is set up. Details are kept short and never include secrets. */
export async function notifyAdmins(title: string, detail = ""): Promise<void> {
  const chat = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!chat || !telegramConfigured()) return;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  await sendTelegram(chat, `<b>${esc(title)}</b>${detail ? `\n${esc(detail)}` : ""}${site ? `\n${site}/admin` : ""}`);
}

export async function setTelegramWebhook(url: string): Promise<{ ok: boolean; message: string }> {
  if (!telegramReady()) return { ok: false, message: "Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in the server environment first." };
  try {
    const res = await fetch(api("setWebhook"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"], drop_pending_updates: true }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = (await res.json()) as { ok: boolean; description?: string };
    return j.ok ? { ok: true, message: "Webhook activated." } : { ok: false, message: j.description ?? "Telegram refused the webhook." };
  } catch {
    return { ok: false, message: "Couldn't reach Telegram. Try again." };
  }
}

export type WebhookInfo = { url: string; pending: number; lastError: string | null } | null;

export async function telegramWebhookInfo(): Promise<WebhookInfo> {
  if (!telegramConfigured()) return null;
  try {
    const res = await fetch(api("getWebhookInfo"), { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    const j = (await res.json()) as { ok: boolean; result?: { url?: string; pending_update_count?: number; last_error_message?: string } };
    if (!j.ok || !j.result) return null;
    return { url: j.result.url ?? "", pending: j.result.pending_update_count ?? 0, lastError: j.result.last_error_message ?? null };
  } catch {
    return null;
  }
}

/** Fire-and-forget alert that still completes on serverless hosts (runs after the response is sent). */
export function alertAdmins(title: string, detail = ""): void {
  try {
    after(() => notifyAdmins(title, detail));
  } catch {
    void notifyAdmins(title, detail);
  }
}
