import "server-only";
import { create, get, nowIso, tableName } from "./appwrite";
import { mailConfigured, sendMail } from "./mail";
import { pushToUser } from "./push";
import { sql } from "./sql";
import { getSettings } from "./settings";
import { site } from "@/lib/site";

/**
 * AI Tips Pro renewal reminders: two per Pro period, for members without auto-renew: about 2 days before it ends, and on the last
 * day (free trials included, with a "keep Pro" message). In-app notification, push, and email when email is set up. Each reminder
 * has a fixed id (member + end date + which one), so nobody gets the same one twice. Returns how many were sent.
 */
export async function sendProReminders(now = Date.now()): Promise<number> {
  const due = await sql<{ id: string; until: string | Date; plan: string; name: string; email: string; disabled: boolean | null }>(
    `SELECT p.id, p.until, p.plan, u.name, u.email, u.disabled FROM ${tableName("tips_pro")} p JOIN ${tableName("users")} u ON u.id = p.id
      WHERE COALESCE(p.auto_renew, false) = false AND p.until > $1 AND p.until < $2 LIMIT 500`,
    [new Date(now).toISOString(), new Date(now + 60 * 3_600_000).toISOString()],
  );
  if (!due.rows.length) return 0;
  const cfg = await getSettings();
  const price = (cfg.proMonthPrice || cfg.proWeekPrice).toLocaleString("en-US");
  const link = `${site.url}/dashboard/tips-pro`;
  let sent = 0;
  for (const r of due.rows) {
    if (r.disabled || r.email.endsWith("@wealthora.test")) continue;
    const until = new Date(r.until);
    const hoursLeft = (until.getTime() - now) / 3_600_000;
    const which = hoursLeft <= 24 ? "last" : hoursLeft >= 36 ? "2d" : null;
    if (!which) continue;
    const id = `prm${r.id}${until.toISOString().slice(0, 10).replace(/-/g, "")}${which}`.slice(0, 80);
    if (await get("notifications", id).catch(() => null)) continue;
    const end = until.toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "long", day: "numeric", month: "long" });
    const trial = r.plan === "trial";
    const title = which === "last" ? (trial ? "Your free Pro trial ends today 💎" : "Your AI Tips Pro ends today 💎") : trial ? "Your free Pro trial ends soon 💎" : "Your AI Tips Pro ends soon 💎";
    const body = `${trial ? "Your free trial" : "Your Pro"} ends ${which === "last" ? "today" : `on ${end}`}. Keep the 85%+ Pro tips, the Pro channel and full Live Scores from ₦${price}. You can also switch on auto-renew.`;
    try {
      await create("notifications", id, { user_id: r.id, title, body, read_at: null, created_at: nowIso() });
    } catch {
      continue; // sent by another server at the same moment
    }
    await pushToUser(r.id, { title, body, url: "/dashboard/tips-pro" }).catch(() => 0);
    if (mailConfigured()) {
      const first = r.name.split(" ")[0] || "there";
      await sendMail({
        to: r.email,
        subject: title.replace(" 💎", ""),
        text: `Hi ${first},\n\n${body}\n\nRenew here: ${link}\n\n18+ · predictions, not guarantees.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.5"><p>Hi ${first},</p><p>${body}</p><p><a href="${link}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:11px 22px;display:inline-block">Keep AI Tips Pro</a></p><p style="font-size:12px;color:#6b7280">18+ · predictions, not guarantees.</p></div>`,
      }).catch(() => false);
    }
    sent++;
  }
  return sent;
}

/**
 * Win-back: on a Monday after a good Pro week (8+ graded Pro tips, 75%+ won), members whose Pro ended in the last 90 days (and who
 * aren't Pro now) are told how Pro did, with a link to the full record. At most once a fortnight per member (fixed notification
 * id per member and fortnight); the week's run is claimed once, so only one server sends. Returns how many were sent.
 */
export async function sendProWinBack(now = Date.now()): Promise<number> {
  const lagos = new Date(now + 3_600_000);
  if (lagos.getUTCDay() !== 1 || lagos.getUTCHours() < 11) return 0;
  const claimKey = `proWinBack${lagos.toISOString().slice(0, 10).replace(/-/g, "")}`;
  if (await get("settings", claimKey).catch(() => null)) return 0;
  try {
    await create("settings", claimKey, { value: nowIso(), updated_by: null, updated_at: nowIso() });
  } catch {
    return 0;
  }
  const { proRecord } = await import("./aitips");
  const week = (await proRecord(7, now)).week;
  if (week.n < 8 || (week.rate ?? 0) < 0.75) return 0;
  const gone = await sql<{ id: string; name: string; email: string; disabled: boolean | null }>(
    `SELECT p.id, u.name, u.email, u.disabled FROM ${tableName("tips_pro")} p JOIN ${tableName("users")} u ON u.id = p.id
      WHERE p.until < $1 AND p.until > $2 LIMIT 1000`,
    [new Date(now).toISOString(), new Date(now - 90 * 86_400_000).toISOString()],
  );
  const fortnight = Math.floor(now / (14 * 86_400_000));
  const title = `💎 Pro won ${week.won} of ${week.n} tips last week`;
  const body = `AI Tips Pro won ${week.won} of ${week.n} tips (${Math.round((week.rate ?? 0) * 100)}%) last week. Every tip, won or lost, is on our public record. Come back to Pro any time.`;
  const link = `${site.url}/pro-record`;
  let sent = 0;
  for (const r of gone.rows) {
    if (r.disabled || r.email.endsWith("@wealthora.test")) continue;
    try {
      await create("notifications", `pwb${r.id}${fortnight}`.slice(0, 80), { user_id: r.id, title, body, read_at: null, created_at: nowIso() });
    } catch {
      continue;
    }
    await pushToUser(r.id, { title, body, url: "/pro-record" }).catch(() => 0);
    if (mailConfigured()) {
      const first = r.name.split(" ")[0] || "there";
      await sendMail({
        to: r.email,
        subject: title.replace("💎 ", ""),
        text: `Hi ${first},\n\n${body}\n\nSee the record: ${link}\nGet Pro: ${site.url}/dashboard/tips-pro\n\n18+ · predictions, not guarantees.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.5"><p>Hi ${first},</p><p>${body}</p><p><a href="${link}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:11px 22px;display:inline-block">See every Pro tip</a></p><p style="font-size:12px;color:#6b7280">18+ · predictions, not guarantees. Bet only what you can afford to lose.</p></div>`,
      }).catch(() => false);
    }
    sent++;
  }
  return sent;
}
