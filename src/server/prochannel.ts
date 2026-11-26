import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { create, get, listAll, nowIso, Q, remove, update } from "./appwrite";
import { clearSettingsCache } from "./settings";
import { notifyAdmins, sendTelegram, telegramApi } from "./telegram";

/**
 * Connecting the private AI Tips Pro Telegram channel without hunting for its id:
 *  1. Admin → System Health → "Get a connect code" (6 digits, valid 15 minutes).
 *  2. In the new private channel (with the bot as an admin) the owner posts:  /pro 123456
 *  3. The bot (webhook, channel_post) checks the code, saves the channel's id, makes an invite link and saves it as the Pro
 *     channel link members see, deletes the /pro message and says it's connected.
 * The code is what stops anyone else adding the bot to their own channel and taking over the Pro posts.
 * TELEGRAM_PRO_CHAT in the server settings, if set, still wins over the connected channel.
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

// ---------- Protecting the Pro channel ----------
/**
 * Every Pro member gets their own join link (made by the bot, valid 24 hours, and it only *asks* to join). When someone uses it,
 * Telegram sends the bot a join request with the link's name, which carries the member's id; the bot lets them in only if that
 * member has Pro right now and hasn't already brought a different Telegram account in. So a link passed to a friend lets nobody
 * else in. When a member's Pro ends, the bot removes them from the channel (they can come back after renewing).
 * "Lock the channel" (Admin → System Health) cancels the old shared invite link, so only personal links work from then on.
 * Needs the bot to be a channel admin with "Invite users via link" (and "Ban users" / remove subscribers, to remove members).
 */
type TgMember = { user_id: string; tg_user_id: string; tg_name: string | null; joined_at: string };
type Answer = { ok?: boolean; result?: unknown; description?: string };
const linkName = (userId: string) => `wb${userId}`.slice(0, 32);

/** The member's personal join link (reused while it has an hour left), or why there isn't one. */
export async function proJoinLink(userId: string, now = Date.now()): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  const { proUntil } = await import("./tipspro");
  if (!(await proUntil(userId, now))) return { ok: false, error: "Your AI Tips Pro has ended. Renew it to join the channel." };
  const chat = await proChatId();
  if (!chat) return { ok: false, error: "The Pro channel isn't set up yet. Please try again later." };
  const key = `proInv${userId}`.slice(0, 80);
  const saved = await read(key).catch(() => null);
  if (saved) {
    const s = JSON.parse(saved) as { link: string; until: number };
    if (s.until - now > 3_600_000) return { ok: true, link: s.link };
  }
  const until = now + 86_400_000;
  const r = (await telegramApi("createChatInviteLink", { chat_id: chat, name: linkName(userId), creates_join_request: true, expire_date: Math.floor(until / 1000) }).catch(() => null)) as (Answer & { result?: { invite_link?: string } }) | null;
  if (!r?.ok || !r.result?.invite_link) return { ok: false, error: "We couldn't make your link just now. Please try again in a minute." };
  await put(key, JSON.stringify({ link: r.result.invite_link, until }));
  return { ok: true, link: r.result.invite_link };
}

/** A join request to a chat the bot administers: let it in only through an active Pro member's own link, once per member. */
export async function handleJoinRequest(req: { chat: { id: number }; from: { id: number; first_name?: string; username?: string }; invite_link?: { name?: string } }): Promise<void> {
  const chat = await proChatId();
  if (!chat || String(req.chat.id) !== String(chat)) return;
  const name = req.invite_link?.name ?? "";
  const userId = name.startsWith("wb") ? name.slice(2) : "";
  const decline = async (why: string) => {
    await telegramApi("declineChatJoinRequest", { chat_id: req.chat.id, user_id: req.from.id }).catch(() => null);
    await sendTelegram(req.from.id, why).catch(() => false);
  };
  const { proUntil } = await import("./tipspro");
  if (!userId || !(await proUntil(userId).catch(() => null))) {
    await decline("This Wealthora AI Tips Pro link isn't yours or has run out. Get your own link on the AI Tips Pro page after buying Pro: www.wealthorabet.com/dashboard/tips-pro");
    return;
  }
  // One Telegram account per Pro member: a link passed on to a friend doesn't let them in.
  const others = (await listAll<TgMember>("tg_pro_members", [Q.equal("user_id", userId), Q.limit(10)])).filter((m) => m.tg_user_id !== String(req.from.id));
  if (others.length) {
    await decline("This Pro membership already has a Telegram account in the channel. Each Pro membership is for one person.");
    await notifyAdmins("Pro channel: a shared link was refused", `Member ${userId}'s link was used by another Telegram account (${req.from.username ? `@${req.from.username}` : req.from.id}).`).catch(() => {});
    return;
  }
  const ok = (await telegramApi("approveChatJoinRequest", { chat_id: req.chat.id, user_id: req.from.id }).catch(() => null)) as Answer | null;
  if (!ok?.ok) return;
  const id = `tg${req.from.id}`;
  const row = { user_id: userId, tg_user_id: String(req.from.id), tg_name: (req.from.username ? `@${req.from.username}` : req.from.first_name ?? "").slice(0, 100) || null, joined_at: nowIso() };
  if (await get("tg_pro_members", id)) await update("tg_pro_members", id, row);
  else await create("tg_pro_members", id, row).catch(() => {});
}

/** Remove from the channel everyone whose Pro has ended (ban for a minute = removed, and they can rejoin after renewing). */
export async function removeExpiredPro(now = Date.now()): Promise<{ removed: number; failed: number; error: string | null }> {
  const chat = await proChatId();
  if (!chat) return { removed: 0, failed: 0, error: null };
  const { proUntil } = await import("./tipspro");
  let removed = 0, failed = 0, error: string | null = null;
  for (const m of await listAll<TgMember>("tg_pro_members", [Q.limit(5000)])) {
    if (await proUntil(m.user_id, now).catch(() => "keep")) continue;
    const r = (await telegramApi("banChatMember", { chat_id: chat, user_id: Number(m.tg_user_id), until_date: Math.floor(now / 1000) + 60 }).catch(() => null)) as Answer | null;
    if (r?.ok) {
      await telegramApi("unbanChatMember", { chat_id: chat, user_id: Number(m.tg_user_id), only_if_banned: true }).catch(() => null);
      await remove("tg_pro_members", m.$id).catch(() => {});
      await sendTelegram(m.tg_user_id, "Your Wealthora AI Tips Pro has ended, so you've been removed from the Pro channel. Renew Pro and get a new link on the AI Tips Pro page to come back.").catch(() => false);
      removed++;
    } else {
      failed++;
      error = r?.description ?? "Telegram didn't answer";
    }
  }
  return { removed, failed, error };
}

/** For Admin → System Health: members let in through personal links, and whether the channel is locked. */
export async function proChannelMembers(): Promise<{ locked: boolean; members: { tgName: string | null; tgUserId: string; userId: string; joinedAt: string }[] }> {
  const [locked, rows] = await Promise.all([read("proLocked").catch(() => null), listAll<TgMember>("tg_pro_members", [Q.limit(500)]).catch(() => [])]);
  return { locked: locked === "true", members: rows.map((m) => ({ tgName: m.tg_name, tgUserId: m.tg_user_id, userId: m.user_id, joinedAt: m.joined_at })).sort((a, b) => b.joinedAt.localeCompare(a.joinedAt)) };
}

/** Lock the channel: cancel the shared invite link (Telegram replaces it, and the new one is never shown) and use personal links only. */
export async function lockProChannel(): Promise<{ ok: true } | { ok: false; error: string }> {
  const chat = await proChatId();
  if (!chat) return { ok: false, error: "Connect the Pro channel first." };
  const r = (await telegramApi("exportChatInviteLink", { chat_id: chat }).catch(() => null)) as Answer | null;
  if (!r?.ok) return { ok: false, error: `Telegram refused: ${r?.description ?? "no answer"}. Make sure the bot is an admin with "Invite users via link".` };
  await Promise.all([put("proLocked", "true"), put("proTelegramLink", "")]);
  clearSettingsCache();
  return { ok: true };
}

/** True once an admin has locked the channel (members then join only through personal links). */
export const proChannelLocked = async () => (await read("proLocked").catch(() => null)) === "true";
