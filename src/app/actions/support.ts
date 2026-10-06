"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { formatTime } from "@/lib/format";
import { CHAT_CATEGORY, SUPPORT_CATEGORIES } from "@/lib/support";
import { count, first, get, listAll, newId, nowIso, op, Q, transact } from "@/server/appwrite";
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

// ---------------------------------------------------------------------------------------------------------------
// Live chat (the bubble on every dashboard page). A chat is a support request in the "Live chat" category, so the team
// answers it from Admin → Support like any other, and the member keeps the whole conversation.
// ---------------------------------------------------------------------------------------------------------------
export type ChatMessage = { id: string; mine: boolean; body: string; time: string };
export type ChatView = { ticketId: string | null; messages: ChatMessage[]; error?: string };

async function openChat(userId: string) {
  return first<Ticket>("support_tickets", [Q.equal("user_id", userId), Q.equal("category", CHAT_CATEGORY), Q.notEqual("status", "closed"), Q.desc("created_at")]);
}

async function chatMessages(ticketId: string): Promise<ChatMessage[]> {
  const rows = await listAll<{ author_role: string; body: string; created_at: string }>("ticket_messages", [Q.equal("ticket_id", ticketId), Q.asc("created_at")]);
  return rows.slice(-100).map((m) => ({ id: m.$id, mine: m.author_role !== "admin", body: m.body, time: formatTime(m.created_at) }));
}

/** The member's current chat, if they have one. The chat panel calls this every few seconds while it is open. */
export async function chatFetch(): Promise<ChatView> {
  const user = await requireUser();
  const t = await openChat(user.id);
  return t ? { ticketId: t.$id, messages: await chatMessages(t.$id) } : { ticketId: null, messages: [] };
}

/** Send a chat message. The first one starts the conversation. */
export async function chatSend(text: string): Promise<ChatView> {
  const user = await requireUser();
  const body = typeof text === "string" ? text.trim() : "";
  const current = await openChat(user.id);
  const fail = async (error: string): Promise<ChatView> => ({ ticketId: current?.$id ?? null, messages: current ? await chatMessages(current.$id) : [], error });
  if (body.length < 1 || body.length > 2000) return fail("Write a message of up to 2,000 characters.");
  // Stops a stuck key or a script flooding the team.
  const recent = await count("ticket_messages", [Q.equal("author_id", user.id), Q.gt("created_at", new Date(Date.now() - 10 * 60_000).toISOString())]);
  if (recent >= 30) return fail("You're sending messages very quickly. Give us a moment to reply.");

  const now = nowIso();
  let id = current?.$id;
  if (id) {
    await transact([
      op.create("ticket_messages", newId(), { ticket_id: id, author_id: user.id, author_role: "member", body, created_at: now }),
      op.update("support_tickets", id, { status: "open", last_from: "member", updated_at: now }),
    ]);
  } else {
    id = newId();
    await transact([
      op.create("support_tickets", id, { user_id: user.id, subject: `Live chat with ${user.name}`.slice(0, 150), status: "open", category: CHAT_CATEGORY, last_from: "member", updated_at: now, created_at: now }),
      op.create("ticket_messages", newId(), { ticket_id: id, author_id: user.id, author_role: "member", body, created_at: now }),
      auditOp({ actor: user, action: "started a live chat with support", target: id, ip: await clientIp() }),
    ]);
  }
  revalidatePath("/admin/support");
  revalidatePath(`/admin/support/${id}`);
  return { ticketId: id, messages: await chatMessages(id) };
}
