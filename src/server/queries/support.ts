import "server-only";
import { formatDateTime } from "@/lib/format";
import { get, getMany, list, listAll, Q } from "../appwrite";

export type TicketRow = { id: string; subject: string; category: string; status: string; lastFrom: string; updated: string; member?: string; email?: string };
export type Message = { id: string; role: "member" | "admin"; body: string; when: string; author: string };

type T = { user_id: string; subject: string; status: string; category: string | null; last_from: string | null; updated_at: string | null; created_at: string };
const row = (t: T & { $id: string }, u?: { name: string; email: string }): TicketRow => ({
  id: t.$id,
  subject: t.subject,
  category: t.category ?? "Other",
  status: t.status,
  lastFrom: t.last_from ?? "member",
  updated: formatDateTime(t.updated_at ?? t.created_at),
  member: u?.name,
  email: u?.email,
});

export async function myTickets(userId: string): Promise<TicketRow[]> {
  const { rows } = await list<T>("support_tickets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(50)]);
  return rows.map((t) => row(t));
}

export async function adminTickets(filter: "open" | "answered" | "closed" | "all"): Promise<TicketRow[]> {
  const { rows } = await list<T>("support_tickets", [...(filter === "all" ? [] : [Q.equal("status", filter)]), Q.desc("created_at"), Q.limit(100)]);
  const users = await getMany<{ name: string; email: string }>("users", rows.map((r) => r.user_id));
  return rows.map((t) => row(t, users.get(t.user_id)));
}

export async function ticketThread(id: string): Promise<{ ticket: TicketRow & { userId: string }; messages: Message[] } | null> {
  const t = await get<T>("support_tickets", id).catch(() => null);
  if (!t) return null;
  const [msgs, user] = await Promise.all([
    listAll<{ author_id: string; author_role: string; body: string; created_at: string }>("ticket_messages", [Q.equal("ticket_id", id), Q.asc("created_at")]),
    get<{ name: string; email: string }>("users", t.user_id).catch(() => null),
  ]);
  const authors = await getMany<{ name: string }>("users", msgs.map((m) => m.author_id));
  return {
    ticket: { ...row(t, user ?? undefined), userId: t.user_id },
    messages: msgs.map((m) => ({
      id: (m as unknown as { $id: string }).$id,
      role: m.author_role === "admin" ? "admin" : "member",
      body: m.body,
      when: formatDateTime(m.created_at),
      author: m.author_role === "admin" ? "Wealthora Bet support" : (authors.get(m.author_id)?.name ?? "Member"),
    })),
  };
}
