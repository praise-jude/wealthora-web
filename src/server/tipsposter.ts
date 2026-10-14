import "server-only";
import { create, get, getMany, remove, tableName, update } from "./appwrite";
import { mailConfigured, sendMail } from "./mail";
import { pushToUser } from "./push";
import { sql } from "./sql";
import { proAcca, tipsDay, tipsFor, tipsRecord } from "./aitips";
import { proChatTargets } from "./prochannel";
import { formatOdds } from "@/lib/betting";
import { aiOff, gameOff } from "./gamecontrols";
import { site } from "@/lib/site";
import { alertAdmins, sendTelegram, sendTelegramPhoto, telegramChannelCheck, telegramConfigured } from "./telegram";

/**
 * Posts AI Tips to a Telegram channel by itself, so the channel grows without anyone posting:
 *  - every morning from 08:00 (Lagos), once today's tips are ready: the tips picture with the list and a link;
 *  - every day after the last tip is graded (or by 09:00 the next morning): yesterday's results, wins and losses alike.
 *  - the private AI Tips Pro channel (TELEGRAM_PRO_CHAT), from 08:00: every tip of the day, free and Pro, and the Pro accumulator.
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
  const proChats = await proChatTargets();
  if ((!chat && !proChats.length) || !telegramConfigured() || (await aiOff("tips")) || (await gameOff("telegram"))) return [];
  const done: string[] = [];
  const link = `${site.url}/tips`;
  const day = tipsDay(now);

  // Pro channel: all of today's tips and the Pro accumulator.
  if (proChats.length && (force || lagosHour(now) >= 8)) {
    const all = (await tipsFor(day, true)).filter((t) => t.result === "pending");
    const key = `tgPro${day.replace(/-/g, "")}`;
    if (all.length >= 3 && (await claim(key))) {
      const acca = proAcca(all, now);
      const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      const text = [
        `💎 <b>AI Tips Pro · ${esc(date)}</b>`, "",
        ...all.map((t) => `${t.pro ? "💎" : "•"} ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%${t.odds ? ` · ${formatOdds(t.odds)}` : ""})`),
        ...(acca ? ["", `🎯 <b>Pro accumulator</b> (all four win together about ${Math.round(acca.chance * 100)}% of the time${acca.odds ? `, odds about ${formatOdds(acca.odds)}` : ""}):`, ...acca.legs.map((t) => `   ${esc(t.match)}: ${esc(t.label)}`)] : []),
        "", "💎 = Pro-only tip", `Reasons and results: ${link}#pro`, "18+ · predictions, not guarantees. Please don't share this channel.",
      ].join("\n");
      let sent: string | null = null;
      for (const id of proChats) if (await sendTelegram(id, text.slice(0, 3900))) { sent = id; break; }
      if (sent) {
        done.push("pro tips");
        if (sent !== proChats[0]) alertAdmins("AI Tips Pro: TELEGRAM_PRO_CHAT is wrong", `Telegram refused ${proChats[0]} (TELEGRAM_PRO_CHAT in Vercel), so today's Pro tips went to the channel connected with /pro instead. Remove or fix TELEGRAM_PRO_CHAT in Vercel.`);
      } else {
        await remove("settings", key).catch(() => {});
        done.push(`Telegram refused the Pro post to ${proChats.join(" and ")} (check TELEGRAM_PRO_CHAT and the bot's admin rights there)`);
      }
    }
  }
  if (!chat) return done;

  // Morning tips.
  if (force || lagosHour(now) >= 8) {
    const tips = (await tipsFor(day)).filter((t) => t.result === "pending");
    if (force && tips.length < 3) done.push(`not posted: only ${tips.length} tip${tips.length === 1 ? "" : "s"} still to play today (3 needed)`);
    else if (force && (await get("settings", `tgTips${day.replace(/-/g, "")}`))) done.push("today's tips were already posted");
    if (tips.length >= 3 && (await claim(`tgTips${day.replace(/-/g, "")}`))) {
      const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      // 📺 marks matches with live video on the site.
      const fx = await getMany<{ stream_url: string | null }>("fixtures", tips.map((t) => t.fixtureId)).catch(() => new Map<string, { stream_url: string | null }>());
      const anyVideo = tips.slice(0, 8).some((t) => fx.get(t.fixtureId)?.stream_url);
      const caption = [
        `⚽ <b>Wealthora AI Tips · ${esc(date)}</b>`, "",
        ...tips.slice(0, 8).map((t) => `• ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%)${fx.get(t.fixtureId)?.stream_url ? " 📺" : ""}`),
        "", ...(anyVideo ? ["📺 = watch the match live on our site", ""] : []), `All tips, reasons and our record: ${link}`, "18+ · predictions, not guarantees",
      ].join("\n");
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

/**
 * Daily AI Tips for members who ticked "Daily AI Tips" in Settings → Alerts: a phone alert (on devices with push on) and an email
 * (when email is set up), every morning from 08:00 once today's tips are ready. Sent in batches of 150 per run so a long list
 * never times out; where it got to is kept in the settings row "tipsDigest<day>", so nobody gets it twice.
 */
export async function sendTipsDigest(now = Date.now()): Promise<number> {
  if (lagosHour(now) < 8 || (await aiOff("tips")) || (await gameOff("tipsalerts"))) return 0;
  const day = tipsDay(now);
  const tips = (await tipsFor(day)).filter((t) => t.result === "pending");
  if (tips.length < 3) return 0;
  const key = `tipsDigest${day.replace(/-/g, "")}`;
  const row = await get<{ value: string }>("settings", key);
  const state = row ? (JSON.parse(row.value) as { after: string; done: boolean }) : { after: "", done: false };
  if (state.done) return 0;
  const users = await sql<{ id: string; name: string; email: string; disabled: boolean | null }>(
    `SELECT id, name, email, disabled FROM ${tableName("users")} WHERE notify_tips IS TRUE AND id > $1 ORDER BY id LIMIT 150`,
    [state.after],
  );
  const top = tips.slice(0, 6);
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  const link = `${site.url}/tips`;
  let sent = 0;
  for (const u of users.rows) {
    if (u.disabled || u.email.endsWith("@wealthora.test")) continue;
    await pushToUser(u.id, { title: `Today's AI tips are ready ⚽`, body: top.slice(0, 3).map((t) => `${t.match}: ${t.label} (${Math.round(t.chance / 10)}%)`).join(" · "), url: "/tips" }).catch(() => 0);
    if (mailConfigured()) {
      const first = u.name.split(" ")[0] || "there";
      const rows = top.map((t) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee"><div style="font-size:12px;color:#6b7280">${esc(t.league)}</div><div style="font-weight:700">${esc(t.match)}</div><div style="color:#ff9300;font-weight:700">${esc(t.label)}</div></td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;font-weight:800">${Math.round(t.chance / 10)}%</td></tr>`).join("");
      await sendMail({
        to: u.email,
        subject: `Today's AI football tips · ${date}`,
        text: `Hi ${first},

Today's free AI tips:
${top.map((t) => `- ${t.match}: ${t.label} (${Math.round(t.chance / 10)}%)`).join("\n")}

All tips, reasons and our record: ${link}

You get this because Daily AI Tips is ticked in Settings → Alerts (${site.url}/dashboard/settings#alerts). 18+ · predictions, not guarantees.
`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.5">
  <div style="background:#000;padding:16px 22px;border-radius:8px 8px 0 0;color:#fff;font-weight:800;letter-spacing:.12em">WEALTHORA <span style="color:#ff9300">BET</span> · AI TIPS</div>
  <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;padding:22px">
    <p>Hi ${esc(first)}, here are today's free AI tips (${esc(date)}):</p>
    <table style="width:100%;border-collapse:collapse">${rows}</table>
    <p style="margin:22px 0"><a href="${esc(link)}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:11px 22px;display:inline-block">See all tips and our record</a></p>
    <p style="font-size:12px;color:#6b7280">Each tip shows its chance; none is ever sure. 18+ · bet only what you can afford to lose. You get this because Daily AI Tips is ticked in <a href="${esc(site.url)}/dashboard/settings#alerts">Settings → Alerts</a>; untick it to stop.</p>
  </div></div>`,
      }).catch(() => false);
    }
    sent++;
  }
  const last = users.rows.at(-1)?.id ?? state.after;
  const value = JSON.stringify({ after: last, done: users.rows.length < 150 });
  if (row) await update("settings", key, { value, updated_at: new Date().toISOString() });
  else await create("settings", key, { value, updated_by: null, updated_at: new Date().toISOString() }).catch(() => {});
  return sent;
}
