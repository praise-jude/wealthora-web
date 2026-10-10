import "server-only";
import { create, get, remove } from "./appwrite";
import { tipsDay, tipsFor, tipsRecord } from "./aitips";
import { aiOff } from "./gamecontrols";
import { site } from "@/lib/site";
import { sendTelegram, sendTelegramPhoto, telegramChannelCheck, telegramConfigured } from "./telegram";

/**
 * Posts AI Tips to a Telegram channel by itself, so the channel grows without anyone posting:
 *  - every morning from 08:00 (Lagos), once today's tips are ready: the tips picture with the list and a link;
 *  - every day after the last tip is graded (or by 09:00 the next morning): yesterday's results, wins and losses alike.
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_TIPS_CHAT (the channel's @username or id; add the bot to the channel as an admin).
 * Each post happens once: a marker row is claimed first (settings "tgTips<day>" / "tgRes<day>"), so two servers never both post.
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const lagosHour = (now: number) => new Date(now + 3_600_000).getUTCHours();

async function claim(key: string): Promise<boolean> {
  if (await get("settings", key)) return false;
  try {
    await create("settings", key, { value: new Date().toISOString(), updated_by: null, updated_at: new Date().toISOString() });
    return true;
  } catch {
    return false;
  }
}

/** `force` (admin "Post now"): post today's tips even before 08:00; still only once a day. Returns what was posted, or why not. */
export async function postTipsToTelegram(now = Date.now(), force = false): Promise<string[]> {
  const chat = process.env.TELEGRAM_TIPS_CHAT?.trim();
  if (!chat || !telegramConfigured() || (await aiOff("tips"))) return [];
  const done: string[] = [];
  const link = `${site.url}/tips`;

  // Morning tips.
  const day = tipsDay(now);
  if (force || lagosHour(now) >= 8) {
    const tips = (await tipsFor(day)).filter((t) => t.result === "pending");
    if (force && tips.length < 3) done.push(`not posted: only ${tips.length} tip${tips.length === 1 ? "" : "s"} still to play today (3 needed)`);
    else if (force && (await get("settings", `tgTips${day.replace(/-/g, "")}`))) done.push("today's tips were already posted");
    if (tips.length >= 3 && (await claim(`tgTips${day.replace(/-/g, "")}`))) {
      const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      const caption = [`⚽ <b>Wealthora AI Tips · ${esc(date)}</b>`, "", ...tips.slice(0, 8).map((t) => `• ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%)`), "", `All tips, reasons and our record: ${link}`, "18+ · predictions, not guarantees"].join("\n");
      if (await sendTelegramPhoto(chat, `${site.url}/tips/image?d=${day}`, caption)) done.push("tips");
      else {
        // Telegram refused: free the marker so the next run tries again.
        await remove("settings", `tgTips${day.replace(/-/g, "")}`).catch(() => {});
        done.push("Telegram refused the post (check the channel and the bot's admin rights)");
      }
    }
  }

  // Yesterday's results (once every tip is graded, or by 09:00 the next morning).
  const yday = tipsDay(now - 86_400_000);
  const ytips = (await tipsFor(yday)).filter((t) => t.result !== "void");
  const graded = ytips.filter((t) => t.result !== "pending");
  if (graded.length && (graded.length === ytips.length || lagosHour(now) >= 9) && (await claim(`tgRes${yday.replace(/-/g, "")}`))) {
    const won = graded.filter((t) => t.result === "won").length;
    const rec = await tipsRecord(30, now);
    const text = [
      `📊 <b>Yesterday's AI Tips: ${won} of ${graded.length} won</b>`, "",
      ...graded.map((t) => `${t.result === "won" ? "✅" : "❌"} ${esc(t.match)} ${t.score ?? ""}: ${esc(t.label)}`), "",
      rec.rate !== null ? `Last 30 days: ${rec.won} won, ${rec.lost} lost (${rec.rate}%).` : "", `Today's tips: ${link}`,
    ].filter(Boolean).join("\n");
    if (await sendTelegram(chat, text)) done.push("results");
  }
  return done;
}

/** For Admin → System Health: the tips channel set in TELEGRAM_TIPS_CHAT and whether the bot can post there. */
export async function tipsChannelStatus() {
  const chat = process.env.TELEGRAM_TIPS_CHAT?.trim() || null;
  if (!chat) return { chat: null, found: false, title: null, canPost: false, error: "TELEGRAM_TIPS_CHAT is not set." };
  return { chat, ...(await telegramChannelCheck(chat)) };
}
