import { sendTelegram, validTelegramSecret } from "@/server/telegram";
import { handleJoinRequest, handleProChannelPost } from "@/server/prochannel";
import { handleBotConnect } from "@/server/tgbot";
import { site, formatPhone } from "@/lib/site";

export const dynamic = "force-dynamic";

type JoinRequest = { chat: { id: number }; from: { id: number; first_name?: string; username?: string }; invite_link?: { name?: string } };
type Update = { chat_join_request?: JoinRequest; message?: { chat?: { id?: number; type?: string }; text?: string }; channel_post?: { message_id?: number; chat?: { id?: number; type?: string }; text?: string } };

/**
 * Telegram webhook. Telegram calls this with the secret token we registered, so anything without it is rejected.
 * The bot is deliberately simple and never handles money or accounts: it greets, gives support contacts, and tells an
 * admin the chat id to put in TELEGRAM_ADMIN_CHAT_ID. Members are never asked for passwords, codes or wallet keys here.
 */
export async function POST(request: Request) {
  if (!validTelegramSecret(request.headers.get("x-telegram-bot-api-secret-token"))) return new Response("forbidden", { status: 403 });

  let update: Update;
  try {
    update = (await request.json()) as Update;
  } catch {
    return new Response("bad request", { status: 400 });
  }
  // Someone asking to join the private Pro channel through a personal link: in only if it is an active Pro member's own link.
  if (update.chat_join_request?.chat?.id && update.chat_join_request.from?.id) {
    await handleJoinRequest(update.chat_join_request).catch((e) => console.error("[pro join]", e instanceof Error ? e.message : e));
    return new Response("ok");
  }
  // A post in a channel the bot administers: only "/pro <code>" (connecting the AI Tips Pro channel) does anything.
  const post = update.channel_post;
  if (post?.chat?.id && post.message_id && post.text) {
    // "/connect CODE": a Tipster Telegram Bot customer connecting their own channel; otherwise "/pro CODE" (our Pro channel).
    const handled = await handleBotConnect(post.chat.id, post.text, post.message_id).catch(() => false);
    if (!handled) await handleProChannelPost(post.chat.id, post.text, post.message_id).catch(() => {});
    return new Response("ok");
  }
  const chatId = update.message?.chat?.id;
  const text = (update.message?.text ?? "").trim();
  if (!chatId) return new Response("ok");

  const command = text.split(/[\s@]/)[0]?.toLowerCase() ?? "";
  let reply: string;
  if (command === "/chatid") {
    reply = `This chat's id is <code>${chatId}</code>.\nAn admin can put it in TELEGRAM_ADMIN_CHAT_ID to receive Wealthora Bet alerts here.`;
  } else if (command === "/start") {
    reply = `Welcome to Wealthora Bet.\nFor help with deposits, verification or withdrawals, message us on WhatsApp ${formatPhone(site.supportWhatsapp)} or email ${site.supportEmail}.\n\nWe will never ask for your password, one-time codes or wallet keys.`;
  } else {
    reply = `Thanks for your message. This bot can't see your account. For help, WhatsApp ${formatPhone(site.supportWhatsapp)} or email ${site.supportEmail}.\n\nNever share your password, one-time codes or wallet keys with anyone.`;
  }
  await sendTelegram(chatId, reply);
  return new Response("ok");
}
