import "server-only";
import { create, get, getMany, listAll, Q, remove, tableName, update } from "./appwrite";
import { mailConfigured, sendMail } from "./mail";
import { pushToUser } from "./push";
import { sql } from "./sql";
import { proAcca, proRecord, tipsDay, tipsFor } from "./aitips";
import { allTipsRecord } from "./tipsboard";
import { proChatTargets } from "./prochannel";
import { formatOdds } from "@/lib/betting";
import { aiOff, gameOff } from "./gamecontrols";
import { site } from "@/lib/site";
import { alertAdmins, sendTelegram, sendTelegramPhoto, sendTelegramPhotoFile, telegramChannelCheck, telegramConfigured } from "./telegram";
import { proTipsCard, resultsCard } from "./tipimage";
import { tipsAsText } from "@/lib/tipstext";
import { listSponsors } from "./sponsors";

/**
 * Posts AI Tips to a Telegram channel by itself, so the channel grows without anyone posting:
 *  - every morning from 08:00 (Lagos), once today's tips are ready: the tips picture with the list and a link;
 *  - every day after the last tip is graded (or by 09:00 the next morning): yesterday's results, wins and losses alike.
 *  - the private AI Tips Pro channel (TELEGRAM_PRO_CHAT), from 08:00: the Pro card (every tip of the day, free and Pro, and the
 *    Pro accumulator), and once yesterday's tips are graded the Pro results card (winners first, and how the accumulator did).
 * Needs TELEGRAM_BOT_TOKEN and TELEGRAM_TIPS_CHAT (the channel's @username or id; add the bot to the channel as an admin).
 * Each post happens once: a marker row is claimed first (settings "tgTips<day>" / "tgRes<day>"), so two servers never both post.
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** A photo caption must stay under 1,024 characters: past that, keep the first line and the closing lines (cutting mid-tag breaks the HTML). */
const fitCaption = (text: string, tail: string) => (text.length <= 1000 ? text : `${text.split("\n")[0]}\n\n${tail}`);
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
  // The headline sponsor (Admin → Content → Sponsors), named on every card and caption it pays for.
  const sponsor = (await listSponsors().catch(() => [])).find((x) => x.tier === "headline") ?? null;
  const sponsorLine = sponsor ? `🤝 Sponsored by ${sponsor.url ? `<a href="${esc(sponsor.url)}">${esc(sponsor.name)}</a>` : `<b>${esc(sponsor.name)}</b>`}` : "";
  const day = tipsDay(now);

  // Pro channel: all of today's tips and the Pro accumulator.
  if (proChats.length && (force || lagosHour(now) >= 8)) {
    const all = (await tipsFor(day, true)).filter((t) => t.result === "pending");
    const key = `tgPro${day.replace(/-/g, "")}`;
    // Any day with a tip gets its post (a quiet Monday may have only one, and Pro members still paid for it).
    if (all.length >= 1 && (await claim(key))) {
      const acca = proAcca(all, now);
      const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      const text = [
        `💎 <b>AI Tips Pro · ${esc(date)}</b>`, "",
        ...all.map((t) => `${t.pro ? "💎" : "•"} ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%${t.odds ? ` · ${formatOdds(t.odds)}` : ""})`),
        ...(acca ? ["", `🎯 <b>Pro accumulator</b> (all four win together about ${Math.round(acca.chance * 100)}% of the time${acca.odds ? `, odds about ${formatOdds(acca.odds)}` : ""}):`, ...acca.legs.map((t) => `   ${esc(t.match)}: ${esc(t.label)}`)] : []),
        "", "💎 = Pro-only tip", `Reasons and results: ${link}#pro`, "18+ · predictions, not guarantees. Please don't share this channel.",
      ].join("\n");
      const caption = [
        `💎 <b>AI Tips Pro · ${esc(date)}</b>`,
        `${all.length} tips today, ${all.filter((t) => t.pro).length} of them Pro-only (in gold).`,
        ...(acca ? [`🎯 Pro accumulator: ${acca.legs.map((t) => esc(t.label)).join(" + ")}${acca.odds ? ` (odds about ${formatOdds(acca.odds)})` : ""}`] : []),
        "", `Reasons and results: ${link}#pro`, ...(sponsorLine ? [sponsorLine] : []), "18+ · predictions, not guarantees. Please don't share this channel.",
      ].join("\n");
      const record = await allTipsRecord(30, now).catch(() => ({ won: 0, lost: 0, rate: null }));
      const card = await proTipsCard(day, all, acca, record, sponsor?.name).catch((e) => (console.error("[pro card]", e instanceof Error ? e.message : e), null));
      let sent: string | null = null;
      for (const id of proChats) {
        // The designed card first; the plain list if the picture can't be made or sent.
        if ((card && (await sendTelegramPhotoFile(id, card, fitCaption(caption, `Reasons and results: ${link}#pro`)))) || (await sendTelegram(id, text.slice(0, 3900)))) { sent = id; break; }
      }
      if (sent) {
        // The same tips as plain text right after the picture, so they can be copied into a bet slip (Telegram: long-press → Copy).
        await sendTelegram(sent, esc(tipsAsText(day, all, acca))).catch(() => false);
        // Remember the accumulator's legs so tomorrow's results card can say how it did.
        // ...and which tips went out, so Pro tips added later in the day are posted as an update (below).
        await update("settings", key, { value: JSON.stringify({ at: new Date(now).toISOString(), acca: acca?.legs.map((t) => t.id) ?? [], ids: all.map((t) => t.id) }), updated_at: new Date().toISOString() }).catch(() => {});
        done.push("pro tips");
        if (sent !== proChats[0]) alertAdmins("AI Tips Pro: TELEGRAM_PRO_CHAT is wrong", `Telegram refused ${proChats[0]} (TELEGRAM_PRO_CHAT in the server settings), so today's Pro tips went to the channel connected with /pro instead. Remove or fix TELEGRAM_PRO_CHAT in the server settings.`);
      } else {
        await remove("settings", key).catch(() => {});
        done.push(`Telegram refused the Pro post to ${proChats.join(" and ")} (check TELEGRAM_PRO_CHAT and the bot's admin rights there)`);
      }
    }
    // Pro tips added after the morning post (matches priced later, or the AI's line letting more through): posted as an update so
    // Pro members never miss one. Each update has its own marker (day + how many tips are then out), so it goes once.
    const morning = await get<{ value: string }>("settings", key).catch(() => null);
    if (morning) {
      let posted: string[] = [];
      try {
        posted = (JSON.parse(morning.value) as { ids?: string[] }).ids ?? [];
      } catch {
        posted = [];
      }
      const fresh = all.filter((t) => t.pro && !posted.includes(t.id) && Date.parse(t.startsAt) > now + 10 * 60_000);
      if (fresh.length && (await claim(`tgProAdd${day.replace(/-/g, "")}${posted.length + fresh.length}`))) {
        const text = [
          `💎 <b>New Pro tip${fresh.length === 1 ? "" : "s"} for today</b>`, "",
          ...fresh.map((t) => `💎 ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%${t.odds ? ` · ${formatOdds(t.odds)}` : ""}) · ${new Date(t.startsAt).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })}`),
          "", `Reasons and results: ${link}#pro`, "18+ · predictions, not guarantees. Please don't share this channel.",
        ].join("\n");
        let ok = false;
        for (const id of proChats) if (await sendTelegram(id, text.slice(0, 3900))) { ok = true; break; }
        if (ok) {
          await update("settings", key, { value: JSON.stringify({ ...(JSON.parse(morning.value) as object), ids: [...posted, ...fresh.map((t) => t.id)] }), updated_at: new Date().toISOString() }).catch(() => {});
          done.push(`${fresh.length} new pro tip${fresh.length === 1 ? "" : "s"}`);
        } else await remove("settings", `tgProAdd${day.replace(/-/g, "")}${posted.length + fresh.length}`).catch(() => {});
      }
    }
  }
  // Pro results: yesterday's tips (free and Pro) once all are graded, or by 09:00 the next morning, with the accumulator.
  const yday = tipsDay(now - 86_400_000);
  if (proChats.length) {
    const ptips = (await tipsFor(yday, true)).filter((t) => t.result !== "void" && t.result !== "withdrawn");
    const pgraded = ptips.filter((t) => t.result !== "pending");
    const key = `tgProRes${yday.replace(/-/g, "")}`;
    if (pgraded.length && (pgraded.length === ptips.length || lagosHour(now) >= 9) && (await claim(key))) {
      const marker = await get<{ value: string }>("settings", `tgPro${yday.replace(/-/g, "")}`).catch(() => null);
      let accaIds: string[] = [];
      try { accaIds = (JSON.parse(marker?.value ?? "{}") as { acca?: string[] }).acca ?? []; } catch { /* old marker: just a date */ }
      const acca = accaIds.map((id) => ptips.find((t) => t.id === id)).filter((t): t is (typeof ptips)[number] => Boolean(t));
      const won = pgraded.filter((t) => t.result === "won");
      const record = await allTipsRecord(30, now).catch(() => ({ won: 0, lost: 0, rate: null }));
      const accaWon = acca.length > 0 && acca.every((t) => t.result === "won");
      const caption = [
        `📊 <b>Yesterday's Pro results: ${won.length} of ${pgraded.length} won</b>`,
        ...won.slice(0, 8).map((t) => `✅ ${esc(t.match)} ${t.score ?? ""}: ${esc(t.label)}${t.odds ? ` @ ${formatOdds(t.odds)}` : ""}${t.pro ? " 💎" : ""}`),
        ...(won.length > 8 ? [`…and ${won.length - 8} more winners`] : []),
        ...(acca.length ? ["", accaWon ? "🎯 <b>The Pro accumulator WON!</b> 🎉" : `🎯 Pro accumulator: ${acca.filter((t) => t.result === "won").length} of ${acca.length} legs won`] : []),
        "", record.rate !== null ? `Last 30 days: ${record.won} won, ${record.lost} lost (${record.rate}%).` : "", `Today's tips come at 08:00 · ${link}#pro`, sponsorLine,
      ].filter((l, i, a) => l || a[i - 1]).join("\n");
      const card = await resultsCard(yday, ptips, { pro: true, acca, record, sponsor: sponsor?.name }).catch((e) => (console.error("[pro results card]", e instanceof Error ? e.message : e), null));
      let sent = false;
      for (const id of proChats) if ((card && (await sendTelegramPhotoFile(id, card, fitCaption(caption, `Today's tips come at 08:00 · ${link}#pro`)))) || (await sendTelegram(id, caption))) { sent = true; break; }
      if (sent) done.push("pro results");
      else await remove("settings", key).catch(() => {});
    }
  }

  if (!chat) return done;

  // Morning tips.
  if (force || lagosHour(now) >= 8) {
    const tips = (await tipsFor(day)).filter((t) => t.result === "pending");
    if (force && tips.length < 1) done.push("not posted: no free tip still to play today");
    else if (force && (await get("settings", `tgTips${day.replace(/-/g, "")}`))) done.push("today's tips were already posted");
    // A quiet day with no free tip but Pro tips: one short honest note instead of silence (from 09:00, once the day's tips are made).
    const proToday = tips.length ? 0 : (await tipsFor(day, true)).filter((t) => t.pro && t.result === "pending").length;
    if (!tips.length && proToday && lagosHour(now) >= 9 && (await claim(`tgTips${day.replace(/-/g, "")}`))) {
      const text = [
        `⚽ <b>Quiet football day</b>`, "",
        `Few matches today, and none where our AI is 70%+ sure for a free tip, so we'd rather not post a weak one.`,
        `💎 Today's ${proToday === 1 ? "pick" : `${proToday} picks`} ${proToday === 1 ? "is" : "are"} in AI Tips Pro: ${site.url}/dashboard/tips-pro`,
        "", `Our record, every tip won or lost: ${site.url}/pro-record`, "18+ · predictions, not guarantees",
      ].join("\n");
      if (await sendTelegram(chat, text)) done.push("quiet-day note");
      else await remove("settings", `tgTips${day.replace(/-/g, "")}`).catch(() => {});
    }
    if (tips.length >= 1 && (await claim(`tgTips${day.replace(/-/g, "")}`))) {
      const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
      // 📺 marks matches with live video on the site.
      const fx = await getMany<{ stream_url: string | null }>("fixtures", tips.map((t) => t.fixtureId)).catch(() => new Map<string, { stream_url: string | null }>());
      const anyVideo = tips.slice(0, 8).some((t) => fx.get(t.fixtureId)?.stream_url);
      const caption = [
        `⚽ <b>Wealthora AI Tips · ${esc(date)}</b>`, "",
        ...tips.slice(0, 8).map((t) => `• ${esc(t.match)}: <b>${esc(t.label)}</b> (${Math.round(t.chance / 10)}%)${fx.get(t.fixtureId)?.stream_url ? " 📺" : ""}`),
        "", ...(anyVideo ? ["📺 = watch the match live on our site", ""] : []), `All tips, reasons and our record: ${link}`, ...(sponsorLine ? [sponsorLine] : []), "18+ · predictions, not guarantees",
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
  const ytips = (await tipsFor(yday)).filter((t) => t.result !== "void" && t.result !== "withdrawn");
  const graded = ytips.filter((t) => t.result !== "pending");
  if (graded.length && (graded.length === ytips.length || lagosHour(now) >= 9) && (await claim(`tgRes${yday.replace(/-/g, "")}`))) {
    const won = graded.filter((t) => t.result === "won").length;
    const rec = await allTipsRecord(30, now);
    const text = [
      `📊 <b>Yesterday's AI Tips: ${won} of ${graded.length} won</b>`, "",
      ...graded.map((t) => `${t.result === "won" ? "✅" : "❌"} ${esc(t.match)} ${t.score ?? ""}: ${esc(t.label)}`), "",
      rec.rate !== null ? `Last 30 days: ${rec.won} won, ${rec.lost} lost (${rec.rate}%).` : "", `Today's tips: ${link}`, sponsorLine,
    ].filter(Boolean).join("\n");
    const card = await resultsCard(yday, ytips, { pro: false, record: rec, sponsor: sponsor?.name }).catch(() => null);
    if ((card && (await sendTelegramPhotoFile(chat, card, fitCaption(text, `Today's tips: ${link}`)))) || (await sendTelegram(chat, text))) done.push("results");
  }

  // Yesterday's Pro results in the free channel: the best advert for Pro is its record. Posted every day once the Pro tips are
  // graded, losses included (the card shows every graded Pro tip), never only on good days.
  const ypro = (await tipsFor(yday, true)).filter((t) => t.pro && t.result !== "void" && t.result !== "withdrawn");
  const pgraded = ypro.filter((t) => t.result !== "pending");
  if (pgraded.length >= 2 && (pgraded.length === ypro.length || lagosHour(now) >= 10) && (await claim(`tgProAd${yday.replace(/-/g, "")}`))) {
    const won = pgraded.filter((t) => t.result === "won");
    const rec = await allTipsRecord(30, now);
    const rule = (await proRecord(7, now).catch(() => null))?.rule;
    const text = [
      `💎 <b>Yesterday's AI Tips Pro: ${won.length} of ${pgraded.length} won</b>`, "",
      ...pgraded.map((t) => `${t.result === "won" ? "✅" : "❌"} ${esc(t.match)} ${t.score ?? ""}: ${esc(t.label)}`), "",
      ...(rule && rule.n >= 5 && rule.rate !== null ? [`📈 Since our 90%+ Pro rule began: <b>${rule.won} of ${rule.n} won (${Math.round(rule.rate * 100)}%)</b>. Every tip: ${site.url}/pro-record`, ""] : []),
      `Pro members get these every morning, plus the Pro accumulator, the private channel and full Live Scores.`,
      `Get Pro: ${site.url}/dashboard/tips-pro`, "18+ · predictions, not guarantees",
    ].join("\n");
    const card = await resultsCard(yday, pgraded, { pro: true, record: rec, sponsor: sponsor?.name, cta: `💎 Get AI Tips Pro → ${new URL(site.url).host.replace(/^www./, "")}` }).catch(() => null);
    if ((card && (await sendTelegramPhotoFile(chat, card, fitCaption(text, `Get Pro: ${site.url}/dashboard/tips-pro`)))) || (await sendTelegram(chat, text))) done.push("pro results advert");
    else await remove("settings", `tgProAd${yday.replace(/-/g, "")}`).catch(() => {});
  }
  return done;
}

/**
 * Yesterday's (or an earlier day's) Pro results as a picture, for WhatsApp Status and other apps: only graded tips, so nothing still
 * to play is ever given away. Null when the day has fewer than 2 graded Pro tips or isn't over yet.
 */
export async function proResultsPicture(day: string, now = Date.now()): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day >= tipsDay(now)) return null;
  const graded = (await tipsFor(day, true)).filter((t) => t.pro && (t.result === "won" || t.result === "lost"));
  if (graded.length < 2) return null;
  return resultsCard(day, graded, { pro: true, record: await allTipsRecord(30, now), cta: `💎 Get AI Tips Pro → ${new URL(site.url).host.replace(/^www./, "")}` });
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
  if (tips.length < 1) return 0;
  const key = `tipsDigest${day.replace(/-/g, "")}`;
  const row = await get<{ value: string }>("settings", key);
  const state = row ? (JSON.parse(row.value) as { after: string; done: boolean }) : { after: "", done: false };
  if (state.done) return 0;
  const users = await sql<{ id: string; name: string; email: string; disabled: boolean | null }>(
    `SELECT id, name, email, disabled FROM ${tableName("users")} WHERE notify_tips IS TRUE AND id > $1 ORDER BY id LIMIT 150`,
    [state.after],
  );
  const top = tips.slice(0, 6);
  const proCount = (await tipsFor(day, true).catch(() => [])).filter((t) => t.pro && t.result === "pending").length;
  const title = `Today's AI tips are ready ⚽ ${tips.length} tips${proCount ? `, ${proCount} Pro 💎` : ""}`;
  const date = new Date(`${day}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
  const link = `${site.url}/tips`;
  let sent = 0;
  for (const u of users.rows) {
    if (u.disabled || u.email.endsWith("@wealthora.test")) continue;
    await pushToUser(u.id, { title, body: top.slice(0, 3).map((t) => `${t.match}: ${t.label} (${Math.round(t.chance / 10)}%)`).join(" · "), url: "/tips" }).catch(() => 0);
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

/**
 * Monday morning (from 09:00 Lagos), once a week: a short report to the admin chat (Telegram, and WhatsApp alerts) on the last 7
 * days: free and Pro records with the money result at level stakes, Corner and First-half tips, Pro sales, and what the AI changed
 * by itself (Pro line, paused pick types, calibration). A marker row per week keeps it to one.
 */
export async function weeklyAiReport(now = Date.now()): Promise<boolean> {
  const lagos = new Date(now + 3_600_000);
  if (lagos.getUTCDay() !== 1 || lagos.getUTCHours() < 9) return false;
  if (!(await claim(`aiWeekly${tipsDay(now).replace(/-/g, "")}`))) return false;
  const since = tipsDay(now - 7 * 86_400_000);
  const rows = (await listAll<{ day: string; result: string; odds: number | null; pro: boolean | null }>("ai_tips", [Q.gte("day", since), Q.equal("result", ["won", "lost"]), Q.limit(2000)]));
  const line = (name: string, l: typeof rows) => {
    if (!l.length) return `${name}: no graded tips`;
    const won = l.filter((t) => t.result === "won").length;
    const priced = l.filter((t) => t.odds);
    const roi = priced.length ? priced.reduce((a, t) => a + (t.result === "won" ? t.odds! / 100 - 1 : -1), 0) / priced.length : null;
    return `${name}: ${won} won, ${l.length - won} lost (${Math.round((won / l.length) * 100)}%)${roi !== null ? ` · money ${roi >= 0 ? "+" : ""}${(roi * 100).toFixed(1)}%` : ""}`;
  };
  const { tipGuard, tipsClv } = await import("./aitips");
  const { cornerTips } = await import("./corners");
  const { halfTips } = await import("./halftips");
  const { proSales } = await import("./tipspro");
  const [g, ct, hf, sales] = await Promise.all([tipGuard(), cornerTips(now, 7).catch(() => null), halfTips(now, 7).catch(() => null), proSales(now).catch(() => null)]);
  const clv = await tipsClv(7, now).catch(() => null);
  const detail = [
    line("💎 Pro", rows.filter((t) => t.pro)),
    line("Free", rows.filter((t) => !t.pro)),
    ct && ct.won + ct.lost ? `Corner tips: ${ct.won} won, ${ct.lost} lost` : "",
    hf && hf.won + hf.lost ? `First-half tips: ${hf.won} won, ${hf.lost} lost` : "",
    sales ? `Pro income 7 days: ₦${Math.round(sales.week / 100).toLocaleString("en-US")} · trials started 30 days: ${sales.trials30} (${sales.trialsPaid30} paid)` : "",
    clv?.n && clv.avg !== null ? `Tips vs later odds: moved our way ${clv.ahead}, against ${clv.behind} · avg ${clv.avg >= 0 ? "+" : ""}${clv.avg.toFixed(1)} pts` : "",
    `AI self-check: Pro line ${Math.round(g.proLine * 100)}% · paused types: ${g.blocked.length ? g.blocked.join(", ") : "none"} · calibration for tips ${g.calAuto ? "ON" : "off"}${g.calTest ? ` (test ${g.calTest.n} matches: ${g.calTest.cal.toFixed(3)} vs bookmakers ${g.calTest.book.toFixed(3)})` : ""}`,
    g.note,
  ].filter(Boolean).join("\n");
  alertAdmins(`Weekly AI report (${since} to ${tipsDay(now - 86_400_000)})`, detail.slice(0, 1500));
  return true;
}
