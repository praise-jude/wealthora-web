import "server-only";
import { randomInt } from "node:crypto";
import { create, get, listAll, nowIso, Q, remove, update } from "./appwrite";
import { apiAccount } from "./apiplatform";
import { tipsDay, tipsFor } from "./aitips";
import { sendTelegram, telegramApi, telegramConfigured } from "./telegram";
import { formatOdds } from "@/lib/betting";

/**
 * Tipster Telegram Bot (white-label, sold as the "tgbot" API product): a tipster adds our bot to their own channel as an admin,
 * gets a connect code in Dashboard → Developer API and posts "/connect CODE" in the channel. From then on, every morning
 * from 08:00 (Lagos) the bot posts the day's AI tips there under the tipster's own name and sign-off, and the next morning
 * yesterday's results, wins and losses alike. Needs an active Tipster Telegram Bot plan (Starter 1 channel, Pro 3).
 * Row id of bot_channels = the Telegram chat id. Each post happens once a day per channel (last_tips_day / last_results_day).
 */
type Channel = { user_id: string; title: string; brand: string | null; footer: string | null; status: string; created_at: string; last_tips_day: string | null; last_results_day: string | null };
export type ChannelView = { id: string; title: string; brand: string | null; footer: string | null; status: string; lastTipsDay: string | null };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const lagosHour = (now: number) => new Date(now + 3_600_000).getUTCHours();

/** How many channels the owner's plan allows right now (0 = no active plan). */
async function channelLimit(userId: string): Promise<number> {
  const a = await apiAccount(userId).catch(() => null);
  const s = a?.subs.tgbot;
  return s?.active ? s.perDay : 0;
}

export async function myChannels(userId: string): Promise<ChannelView[]> {
  return (await listAll<Channel>("bot_channels", [Q.equal("user_id", userId), Q.equal("status", "active"), Q.limit(10)])).map((c) => ({ id: c.$id, title: c.title, brand: c.brand, footer: c.footer, status: c.status, lastTipsDay: c.last_tips_day }));
}

/** A fresh connect code (8 characters, valid 30 minutes) for the owner to post as "/connect CODE" in their channel. */
export async function newConnectCode(userId: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  if (!(await channelLimit(userId))) return { ok: false, error: "Buy a Tipster Telegram Bot plan first (Dashboard → Developer API)." };
  const code = Array.from({ length: 8 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
  await create("settings", `tgbotc${code}`, { value: JSON.stringify({ userId, expires: Date.now() + 30 * 60_000 }), updated_by: userId, updated_at: nowIso() });
  return { ok: true, code };
}

/** A channel post "/connect CODE" (from the Telegram webhook). Returns true when it was a connect attempt. */
export async function handleBotConnect(chatId: number, text: string, messageId: number): Promise<boolean> {
  const m = /^\/connect(?:@\w+)?\s+([A-Z0-9]{8})$/i.exec(text.trim());
  if (!m) return false;
  const code = m[1]!.toUpperCase();
  await telegramApi("deleteMessage", { chat_id: chatId, message_id: messageId }).catch(() => null);
  const row = await get<{ value: string }>("settings", `tgbotc${code}`).catch(() => null);
  const saved = row ? (JSON.parse(row.value) as { userId: string; expires: number }) : null;
  if (!saved || saved.expires < Date.now()) {
    await sendTelegram(chatId, "That connect code isn't valid or has expired. Get a new one in Dashboard → Developer API → Tipster Telegram Bot.");
    return true;
  }
  await remove("settings", `tgbotc${code}`).catch(() => {});
  const limit = await channelLimit(saved.userId);
  const mine = await myChannels(saved.userId);
  if (!limit) {
    await sendTelegram(chatId, "The Tipster Telegram Bot plan for this account isn't active. Renew it in Dashboard → Developer API.");
    return true;
  }
  if (mine.length >= limit && !mine.some((c) => c.id === String(chatId))) {
    await sendTelegram(chatId, `Your plan allows ${limit} channel${limit === 1 ? "" : "s"}. Remove one or upgrade to Pro in Dashboard → Developer API.`);
    return true;
  }
  const chat = (await telegramApi("getChat", { chat_id: chatId }).catch(() => null)) as { result?: { title?: string } } | null;
  const title = chat?.result?.title?.slice(0, 100) ?? "Telegram channel";
  const id = String(chatId);
  if (await get("bot_channels", id).catch(() => null)) await update("bot_channels", id, { user_id: saved.userId, title, status: "active" });
  else await create("bot_channels", id, { user_id: saved.userId, title, brand: null, footer: null, status: "active", created_at: nowIso(), last_tips_day: null, last_results_day: null });
  await sendTelegram(chatId, "✅ Connected. Every morning from 08:00 the day's AI tips are posted here, and yesterday's results the next morning.");
  return true;
}

/** The owner names the posts (header) and the sign-off line (footer, e.g. "Join our VIP: t.me/…"). */
export async function setBranding(userId: string, id: string, brand: string, footer: string): Promise<boolean> {
  const c = await get<Channel>("bot_channels", id).catch(() => null);
  if (!c || c.user_id !== userId) return false;
  await update("bot_channels", id, { brand: brand.trim().replace(/\s+/g, " ").slice(0, 40) || null, footer: footer.trim().slice(0, 200) || null });
  return true;
}
export async function removeChannel(userId: string, id: string): Promise<boolean> {
  const c = await get<Channel>("bot_channels", id).catch(() => null);
  if (!c || c.user_id !== userId) return false;
  await update("bot_channels", id, { status: "removed" });
  return true;
}

/** Post due tips / results to every connected channel whose owner's plan is active. Returns how many posts went out. */
export async function postToBotChannels(now = Date.now()): Promise<number> {
  if (!telegramConfigured() || lagosHour(now) < 8) return 0;
  const channels = await listAll<Channel>("bot_channels", [Q.equal("status", "active"), Q.limit(1000)]);
  if (!channels.length) return 0;
  const day = tipsDay(now), yday = tipsDay(now - 86_400_000);
  const tips = (await tipsFor(day)).filter((t) => t.result === "pending");
  const ytips = (await tipsFor(yday)).filter((t) => t.result !== "void");
  const graded = ytips.filter((t) => t.result !== "pending");
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  const limits = new Map<string, number>();
  let sent = 0;
  for (const c of channels) {
    if (!limits.has(c.user_id)) limits.set(c.user_id, await channelLimit(c.user_id));
    if (!limits.get(c.user_id)) continue;
    const brand = esc(c.brand || c.title);
    const foot = c.footer ? `\n\n${esc(c.footer)}` : "";
    if (c.last_tips_day !== day && tips.length >= 3) {
      const text = [`⚽ <b>${brand} · ${esc(date)}</b>`, "", ...tips.slice(0, 10).map((t) => `• ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%${t.odds ? ` · ${formatOdds(t.odds)}` : ""})`), "", "18+ · predictions, not guarantees"].join("\n") + foot;
      if (await sendTelegram(c.$id, text.slice(0, 3900))) {
        await update("bot_channels", c.$id, { last_tips_day: day }).catch(() => {});
        sent++;
      }
    }
    if (c.last_results_day !== yday && graded.length && (graded.length === ytips.length || lagosHour(now) >= 9)) {
      const won = graded.filter((t) => t.result === "won").length;
      const text = [`📊 <b>${brand}: yesterday ${won} of ${graded.length} won</b>`, "", ...graded.slice(0, 15).map((t) => `${t.result === "won" ? "✅" : "❌"} ${esc(t.match)} ${t.score ?? ""}: ${esc(t.label)}`)].join("\n") + foot;
      if (await sendTelegram(c.$id, text.slice(0, 3900))) {
        await update("bot_channels", c.$id, { last_results_day: yday }).catch(() => {});
        sent++;
      }
    }
  }
  return sent;
}
