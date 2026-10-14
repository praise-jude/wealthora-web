import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { create, get, nowIso, remove, update } from "./appwrite";
import { clearSettingsCache } from "./settings";
import { notifyAdmins, sendTelegram, telegramApi } from "./telegram";

/**
 * Connecting the private AI Tips Pro Telegram channel without hunting for its id:
 *  1. Admin → System Health → "Get a connect code" (6 digits, valid 15 minutes).
 *  2. In the new private channel (with the bot as an admin) the owner posts:  /pro 123456
 *  3. The bot (webhook, channel_post) checks the code, saves the channel's id, makes an invite link and saves it as the Pro
 *     channel link members see, deletes the /pro message and says it's connected.
 * The code is what stops anyone else adding the bot to their own channel and taking over the Pro posts.
 * TELEGRAM_PRO_CHAT in Vercel, if set, still wins over the connected channel.
 */
const CODE_KEY = "proConnectCode";
const hash = (code: string) => createHash("sha256").update(`pro:${code}`).digest("hex");

async function put(key: string, value: string) {
  const row = await get("settings", key);
  if (row) await update("settings", key, { value, updated_at: nowIso() });
  else await create("settings", key, { value, updated_by: null, updated_at: nowIso() });
}
const read = async (key: string) => (await get<{ value: string }>("settings", key))?.value ?? null;

/** The Pro channel to post to: TELEGRAM_PRO_CHAT, else the one connected with /pro. */
export async function proChatId(): Promise<string | null> {
  return process.env.TELEGRAM_PRO_CHAT?.trim() || (await read("proChatId").catch(() => null));
}

/** Where to try the Pro post, in order: TELEGRAM_PRO_CHAT, then the channel connected with /pro (so a stale Vercel id never blocks it). */
export async function proChatTargets(): Promise<string[]> {
  const ids = [process.env.TELEGRAM_PRO_CHAT?.trim(), await read("proChatId").catch(() => null)].filter((x): x is string => Boolean(x));
  return [...new Set(ids)];
}

export async function proChannelState() {
  const [id, title, link] = await Promise.all([proChatId(), read("proChatTitle"), read("proTelegramLink")]);
  return { chatId: id, title, link, fromEnv: Boolean(process.env.TELEGRAM_PRO_CHAT?.trim()) };
}

/** A new 6-digit connect code (the old one stops working). */
export async function newProConnectCode(): Promise<string> {
  const code = String(randomInt(100_000, 1_000_000));
  await put(CODE_KEY, JSON.stringify({ hash: hash(code), expires: Date.now() + 15 * 60_000 }));
  return code;
}

/** A channel post from the webhook. Handles "/pro 123456"; anything else is ignored. */
export async function handleProChannelPost(chatId: number, text: string, messageId: number): Promise<void> {
  const m = /^\/pro(?:@\w+)?\s+(\d{6})$/i.exec(text.trim());
  if (!m) return;
  const raw = await read(CODE_KEY);
  const saved = raw ? (JSON.parse(raw) as { hash: string; expires: number }) : null;
  const ok = saved && saved.expires > Date.now() && timingSafeEqual(Buffer.from(saved.hash), Buffer.from(hash(m[1]!)));
  await telegramApi("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => null);
  if (!ok) {
    await sendTelegram(chatId, "That connect code isn't valid or has expired. Get a new one in Admin → System Health → AI Tips Pro channel.");
    return;
  }
  const link = (await telegramApi("exportChatInviteLink", { chat_id: chatId }).catch(() => null)) as { ok?: boolean; result?: string; description?: string } | null;
  if (!link?.ok || !link.result) {
    await sendTelegram(chatId, `I couldn't make an invite link (${link?.description ?? "no answer"}). Give the bot the "Invite users via link" admin right, then post the code again.`);
    return;
  }
  const chat = (await telegramApi("getChat", { chat_id: chatId }).catch(() => null)) as { result?: { title?: string } } | null;
  await Promise.all([put("proChatId", String(chatId)), put("proChatTitle", chat?.result?.title ?? "Pro channel"), put("proTelegramLink", link.result)]);
  await remove("settings", CODE_KEY).catch(() => {});
  clearSettingsCache();
  await sendTelegram(chatId, "✅ This channel is now connected as the <b>Wealthora AI Tips Pro</b> channel. Every morning from 08:00 the day's tips and the Pro accumulator are posted here.");
  await notifyAdmins("AI Tips Pro channel connected", `${chat?.result?.title ?? chatId}: Pro members now see its invite link.`).catch(() => {});
}
