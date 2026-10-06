"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { SUPPORT_CATEGORIES } from "@/lib/support";
import { count, get, newId, nowIso, op, Q, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";

export type SupportState = { error?: string; success?: string } | undefined;

type Ticket = { user_id: string; subject: string; status: string };

/** Member opens a new request. Capped so one member can't flood the inbox. */
export async function createTicket(_prev: SupportState, form: FormData): Promise<SupportState> {
  const user = await requireUser();
  const subject = String(form.get("subject") ?? "").trim().replace(/\s+/g, " ");
  const category = String(form.get("category") ?? "");
  const body = String(form.get("body") ?? "").trim();
  if (subject.length < 4 || subject.length > 150) return { error: "Give your request a short title (4–150 characters)." };
  if (!SUPPORT_CATEGORIES.includes(category)) return { error: "Choose what it is about." };
  if (body.length < 10 || body.length > 4000) return { error: "Tell us what you need (10–4,000 characters)." };
  const open = await count("support_tickets", [Q.equal("user_id", user.id), Q.notEqual("status", "closed")]);
  if (open >= 5) return { error: "You already have 5 open requests. Please wait for a reply or add to one of them." };

  const id = newId();
  const now = nowIso();
  await transact([
    op.create("support_tickets", id, { user_id: user.id, subject, status: "open", category, last_from: "member", updated_at: now, created_at: now }),
    op.create("ticket_messages", newId(), { ticket_id: id, author_id: user.id, author_role: "member", body, created_at: now }),
    auditOp({ actor: user, action: `opened support request “${subject.slice(0, 80)}” (${category})`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/dashboard/support");
  revalidatePath("/admin/support");
  redirect(`/dashboard/support/${id}`);
}

/** Member adds a message. A closed request reopens. */
export async function memberReply(id: string, _prev: SupportState, form: FormData): Promise<SupportState> {
  const user = await requireUser();
  const body = String(form.get("body") ?? "").trim();
  if (body.length < 2 || body.length > 4000) return { error: "Write your message (up to 4,000 characters)." };
  const t = await get<Ticket>("support_tickets", id).catch(() => null);
  if (!t || t.user_id !== user.id) return { error: "That request wasn't found." };
  const now = nowIso();
  await transact([
    op.create("ticket_messages", newId(), { ticket_id: id, author_id: user.id, author_role: "member", body, created_at: now }),
    op.update("support_tickets", id, { status: "open", last_from: "member", updated_at: now }),
  ]);
  revalidatePath(`/dashboard/support/${id}`);
  revalidatePath("/admin/support");
  return { success: "Sent." };
}

/** Admin replies; the member is notified. Optionally closes the request in the same step. */
export async function adminReply(id: string, _prev: SupportState, form: FormData): Promise<SupportState> {
  const admin = await requireAdmin("support.manage");
  const body = String(form.get("body") ?? "").trim();
  if (body.length < 2 || body.length > 4000) return { error: "Write your reply (up to 4,000 characters)." };
  const t = await get<Ticket>("support_tickets", id).catch(() => null);
  if (!t) return { error: "That request wasn't found." };
  const close = form.get("close") === "on";
  const now = nowIso();
  await transact([
    op.create("ticket_messages", newId(), { ticket_id: id, author_id: admin.id, author_role: "admin", body, created_at: now }),
    op.update("support_tickets", id, { status: close ? "closed" : "answered", last_from: "admin", updated_at: now }),
    op.create("notifications", newId(), { user_id: t.user_id, title: "Wealthora Bet replied to your request", body: `“${t.subject.slice(0, 80)}” has a new reply.`, read_at: null, created_at: now }),
    auditOp({ actor: admin, action: `replied to support request “${t.subject.slice(0, 60)}”${close ? " and closed it" : ""}`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath(`/admin/support/${id}`);
  revalidatePath("/admin/support");
  return { success: close ? "Reply sent and request closed." : "Reply sent." };
}

export async function setTicketStatus(id: string, status: "open" | "closed"): Promise<SupportState> {
  const admin = await requireAdmin("support.manage");
  const t = await get<Ticket>("support_tickets", id).catch(() => null);
  if (!t) return { error: "That request wasn't found." };
  await transact([
    op.update("support_tickets", id, { status, updated_at: nowIso() }),
    auditOp({ actor: admin, action: `${status === "closed" ? "closed" : "reopened"} support request “${t.subject.slice(0, 60)}”`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath(`/admin/support/${id}`);
  revalidatePath("/admin/support");
  return { success: "Updated." };
}
