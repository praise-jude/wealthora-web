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
    const body = `${trial ? "Your free trial" : "Your Pro"} ends ${which === "last" ? "today" : `on ${end}`}. Keep the 70%+ Pro tips, the Pro channel and full Live Scores from ₦${price}. You can also switch on auto-renew.`;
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
