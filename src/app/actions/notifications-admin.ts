"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { bulkCreate, first, newId, nowIso, Q, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { activeMembers, kycUnfinished, type Member } from "@/server/broadcast";
import { alertEmail, mailConfigured, sendMail } from "@/server/mail";
import { saveKycReminder } from "@/server/kycreminder";
import { cleanKycReminder } from "@/lib/kycreminder";

export type BroadcastState = { error?: string; success?: string } | undefined;

/** Save the automatic KYC reminder (on/off, how often, how many, by email, the text). Audit-logged. */
export async function saveKycReminderAction(_prev: BroadcastState, form: FormData): Promise<BroadcastState> {
  const admin = await requireAdmin("content.manage");
  const title = String(form.get("title") ?? "").trim(), body = String(form.get("body") ?? "").trim();
  if (title.length < 3 || title.length > 150) return { error: "Give the reminder a title (3–150 characters)." };
  if (body.length < 5 || body.length > 900) return { error: "Write the reminder (5–900 characters)." };
  const v = cleanKycReminder({ on: form.get("on") === "on", days: form.get("days"), max: form.get("max"), email: form.get("email") === "on", title, body });
  await saveKycReminder(v, admin.id);
  await transact([auditOp({ actor: admin, action: `${v.on ? "switched on" : "switched off"} the automatic KYC reminder (every ${v.days} days, up to ${v.max}${v.email ? ", with email" : ""})`, ip: await clientIp() })]);
  revalidatePath("/admin/notifications");
  return { success: v.on ? `Saved. Members who haven't finished KYC get it now, then every ${v.days} day${v.days === 1 ? "" : "s"}, up to ${v.max} times.` : "Saved. The automatic KYC reminder is off." };
}

/** Emails sent while the admin waits (so the answer can say how many went); a bigger list finishes in the background. */
const SEND_NOW = 60;

async function emailAll(members: Member[], title: string, body: string, kyc: boolean): Promise<number> {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const mail = (m: Member) => ({ to: m.email, ...alertEmail(m.name, title, body, site, kyc
    ? { path: "/dashboard/profile#kyc", button: "Finish my KYC", why: "You get this because you have an account with us and haven't finished identity checks." }
    : { why: "You get this because you have an account with us." }) });
  let sent = 0;
  // Three at a time: quick for a few hundred members without tripping the mail provider's rate limit.
  for (let i = 0; i < members.length; i += 3) sent += (await Promise.all(members.slice(i, i + 3).map((m) => sendMail(mail(m))))).filter(Boolean).length;
  return sent;
}

/**
 * Send a message to every active member, to the members who haven't finished KYC, or to one member by email address. It appears
 * in their Notifications; with "Also send by email" ticked it goes to their inbox too. Audit-logged.
 */
export async function sendNotification(_prev: BroadcastState, form: FormData): Promise<BroadcastState> {
  const admin = await requireAdmin("content.manage");
  const audience = String(form.get("audience") ?? "all");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const byEmail = form.get("byEmail") === "on";
  if (title.length < 3 || title.length > 150) return { error: "Give the message a title (3–150 characters)." };
  if (body.length < 5 || body.length > 900) return { error: "Write the message (5–900 characters)." };
  if (byEmail && !mailConfigured()) return { error: "Email isn't set up (SMTP settings in the server settings), so untick “Also send by email” or set it up first." };
  const now = nowIso();
  const ip = await clientIp();

  let to: Member[];
  let label: string;
  if (audience === "one") {
    const email = String(form.get("email") ?? "").trim().toLowerCase();
    const u = email ? await first<Member>("users", [Q.equal("email", email)]) : null;
    if (!u) return { error: "No member has that email address." };
    to = [u];
    label = email;
  } else if (audience === "kyc") {
    to = await kycUnfinished();
    if (!to.length) return { error: "Every member has finished KYC or is waiting for review: nobody to remind." };
    label = `members who haven't finished KYC (${to.length})`;
  } else {
    to = await activeMembers();
    if (!to.length) return { error: "There are no members to send to yet." };
    label = `all members (${to.length})`;
  }

  await bulkCreate("notifications", to.map((m) => ({ $id: newId(), user_id: m.$id, title, body, read_at: null, created_at: now })));
  await transact([auditOp({ actor: admin, action: `sent a notification${byEmail ? " and email" : ""} to ${label}: ${title}`, target: to.length === 1 ? to[0]!.$id : undefined, ip })]);
  revalidatePath("/dashboard", "layout");

  const who = to.length === 1 ? (to[0]!.name || "the member") : `${to.length} members`;
  if (!byEmail) return { success: `Sent to ${who} (in their Notifications).` };
  if (to.length > SEND_NOW) {
    after(() => emailAll(to, title, body, audience === "kyc").catch((e) => console.error("[broadcast] email failed:", e instanceof Error ? e.message : e)));
    return { success: `Sent to ${who} in their Notifications. The emails are going out now in the background.` };
  }
  const sent = await emailAll(to, title, body, audience === "kyc");
  return sent === to.length
    ? { success: `Sent to ${who}: in their Notifications and by email.` }
    : { error: `In their Notifications for all ${to.length}, but only ${sent} of ${to.length} emails went. Check System Health → email.` };
}
