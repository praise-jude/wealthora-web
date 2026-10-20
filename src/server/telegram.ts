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

/** Call any Bot API method with a JSON body; returns Telegram's JSON answer. */
export async function telegramApi(method: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(api(method), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  return res.json();
}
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

/** Post a picture (by its public address) with an HTML caption, e.g. today's tips to the tips channel. */
export async function sendTelegramPhoto(chatId: string | number, photoUrl: string, caption: string): Promise<boolean> {
  if (!telegramConfigured()) return false;
  try {
    const res = await fetch(api("sendPhoto"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, photo: photoUrl, caption: caption.slice(0, 1000), parse_mode: "HTML" }),
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Post a picture made on the server (PNG bytes, never a public address), e.g. the private Pro tips card. */
export async function sendTelegramPhotoFile(chatId: string | number, png: Uint8Array<ArrayBuffer>, caption: string): Promise<boolean> {
  if (!telegramConfigured()) return false;
  try {
    const form = new FormData();
    form.append("chat_id", String(chatId));
    form.append("caption", caption.slice(0, 1000));
    form.append("parse_mode", "HTML");
    form.append("photo", new Blob([png], { type: "image/png" }), "tips.png");
    const res = await fetch(api("sendPhoto"), { method: "POST", body: form, signal: AbortSignal.timeout(30_000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Can the bot post in this channel? (For the admin check of TELEGRAM_TIPS_CHAT.) */
export async function telegramChannelCheck(chat: string): Promise<{ found: boolean; title: string | null; canPost: boolean; error: string | null }> {
  if (!telegramConfigured()) return { found: false, title: null, canPost: false, error: "TELEGRAM_BOT_TOKEN is not set." };
  try {
    const c = (await (await fetch(api(`getChat?chat_id=${encodeURIComponent(chat)}`), { signal: AbortSignal.timeout(8_000) })).json()) as { ok: boolean; result?: { title?: string }; description?: string };
    if (!c.ok) return { found: false, title: null, canPost: false, error: c.description ?? "Channel not found" };
    const me = (await (await fetch(api("getMe"), { signal: AbortSignal.timeout(8_000) })).json()) as { result?: { id: number } };
    const m = (await (await fetch(api(`getChatMember?chat_id=${encodeURIComponent(chat)}&user_id=${me.result?.id ?? 0}`), { signal: AbortSignal.timeout(8_000) })).json()) as { result?: { status?: string; can_post_messages?: boolean } };
    const canPost = m.result?.status === "creator" || (m.result?.status === "administrator" && m.result.can_post_messages !== false);
    return { found: true, title: c.result?.title ?? null, canPost, error: canPost ? null : "The bot isn't an admin with permission to post in this channel." };
  } catch (e) {
    return { found: false, title: null, canPost: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Alert the admin chat. Safe to call anywhere; does nothing until Telegram is set up. Details are kept short and never include secrets. */
export async function notifyAdmins(title: string, detail = ""): Promise<void> {
  await Promise.allSettled([notifyAdminsTelegram(title, detail), notifyAdminsWhatsApp(title, detail)]);
}

async function notifyAdminsTelegram(title: string, detail: string): Promise<void> {
  const chat = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!chat || !telegramConfigured()) return;
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  await sendTelegram(chat, `<b>${esc(title)}</b>${detail ? `\n${esc(detail)}` : ""}${site ? `\n${site}/admin` : ""}`);
}

/**
 * The same alerts on WhatsApp to the numbers in Admin → Settings → "Admin WhatsApp numbers". The "Activity:" copies of every
 * audit-log line stay on Telegram only, so WhatsApp gets the alerts that need a person, not a message for every click.
 */
async function notifyAdminsWhatsApp(title: string, detail: string): Promise<void> {
  if (title.startsWith("Activity:")) return;
  const { adminWhatsappNumbers, sendWhatsAppAlert, whatsappCloudConfigured } = await import("./whatsapp");
  if (!whatsappCloudConfigured()) return;
  const { getSettings } = await import("./settings");
  const numbers = adminWhatsappNumbers((await getSettings().catch(() => null))?.adminWhatsapp ?? "");
  await Promise.allSettled(numbers.map((n) => sendWhatsAppAlert(n, title, detail.slice(0, 900))));
}

export async function setTelegramWebhook(url: string): Promise<{ ok: boolean; message: string }> {
  if (!telegramReady()) return { ok: false, message: "Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET in the server environment first." };
  try {
    const res = await fetch(api("setWebhook"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, secret_token: process.env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message", "channel_post", "chat_join_request"], drop_pending_updates: true }),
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

/** Mirror one audit-log entry to the admin chat: who did what (and why, when a reason was given). No IP addresses. */
export function forwardAudit(data: Record<string, unknown>): void {
  const who = String(data.actor_label ?? "System");
  const what = String(data.action ?? "");
  // The feed sends one summary per run for its call-offs (freefeed.ts), not one alert per match.
  if (what.startsWith("Data feed: cancelled fixture")) return;
  const why = data.reason ? `\nReason: ${String(data.reason)}` : "";
  alertAdmins(`Activity: ${who}`, `${what}${why}`.slice(0, 800));
}

// ---- Website visitors ----
const BOT_UA = /bot|crawl|spider|slurp|preview|monitor|uptime|headless|lighthouse|curl|wget|python|httpclient|facebookexternalhit|whatsapp|telegram/i;
let windowStart = 0;
let sentThisHour = 0;
let suppressed = 0;
const MAX_PER_HOUR = 25;

/**
 * One message per new browser session. Capped at 25 individual messages an hour so a traffic spike or a bot cannot flood the
 * chat; anything beyond that is counted and reported in one summary line. Only country/city, device, page and referrer are
 * shared. IP addresses are not.
 */
export function notifyVisit(v: { path: string; referrer: string; ua: string; country: string; city: string }): void {
  if (!process.env.TELEGRAM_ADMIN_CHAT_ID || !telegramConfigured()) return;
  if (!v.ua || BOT_UA.test(v.ua)) return;
  const now = Date.now();
  if (now - windowStart > 3_600_000) {
    if (suppressed > 0) alertAdmins("Visitors", `${suppressed} more visitors in the last hour (not listed individually).`);
    windowStart = now;
    sentThisHour = 0;
    suppressed = 0;
  }
  if (sentThisHour >= MAX_PER_HOUR) {
    suppressed += 1;
    return;
  }
  sentThisHour += 1;
  const device = /mobile|android|iphone|ipad/i.test(v.ua) ? "Phone" : "Computer";
  const place = [v.city, v.country].filter(Boolean).join(", ") || "Unknown location";
  alertAdmins("New visitor", `${place} · ${device}\nPage: ${v.path}${v.referrer ? `\nFrom: ${v.referrer}` : ""}`);
}
