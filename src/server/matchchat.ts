/**
 * Watch-party chat: a live chat room on every match page, next to the score and live video. Members post short messages and can
 * share one of their bets on the match (as a booking code others can load). Links, phone numbers and emails are blanked out so the
 * room can't be used to advertise or poach players; a member can post once every 3 seconds; admins can remove messages and mute
 * members.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, list, listAll, newId, nowIso, Q, tableName, update } from "./appwrite.ts";
import { createBooking, type BetRow, type LegRow } from "./betting.ts";
import { sql } from "./sql.ts";

export type ChatMsg = { id: string; name: string; text: string; at: string; mine: boolean };
type Row0 = { fixture_id: string; user_id: string; name: string; text: string; hidden: boolean | null; created_at: string };

/** Blank out links, phone numbers and emails. */
export function cleanText(t: string): string {
  return t
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200)
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.]+\b/g, "•••")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "•••")
    .replace(/\b[\w-]+\.(?:com|ng|net|org|io|co|xyz|bet|me|app|link|ly)\b\S*/gi, "•••")
    .replace(/(?:\+?\d[\d\s-]{8,}\d)/g, "•••");
}

export async function chatMessages(fixtureId: string, viewerId: string, limit = 60): Promise<ChatMsg[]> {
  const { rows } = await list<Row0>("match_chat", [Q.equal("fixture_id", fixtureId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.filter((r) => !r.hidden).reverse().map((r) => ({ id: r.$id, name: r.name, text: r.text, at: r.created_at, mine: r.user_id === viewerId }));
}

export async function postChat(userId: string, fixtureId: string, text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await get<{ name: string; disabled: boolean | null; chat_muted: boolean | null }>("users", userId);
  if (!u || u.disabled) return { ok: false, error: "Your account can't post." };
  if (u.chat_muted) return { ok: false, error: "You can't post in match chat." };
  if (!(await get("fixtures", fixtureId))) return { ok: false, error: "That match wasn't found." };
  const clean = cleanText(text);
  if (clean.length < 1) return { ok: false, error: "Type a message." };
  const r = await sql<{ last: string | null; n: number }>(`SELECT MAX(created_at) AS last, COUNT(*)::int AS n FROM ${tableName("match_chat")} WHERE user_id = $1 AND created_at > $2`, [userId, new Date(Date.now() - 10 * 60_000).toISOString()]);
  const last = r.rows[0]?.last ? new Date(r.rows[0].last).getTime() : 0;
  if (Date.now() - last < 3_000) return { ok: false, error: "Slow down a little." };
  if (Number(r.rows[0]?.n ?? 0) >= 40) return { ok: false, error: "You've posted a lot. Take a short break from chat." };
  await create("match_chat", newId(), { fixture_id: fixtureId, user_id: userId, name: u.name.split(" ")[0]!.slice(0, 40) || "Member", text: clean, hidden: false, created_at: nowIso() });
  return { ok: true };
}

/** Share one of the member's open bets on this match into the chat, with a booking code for its picks that are still open. */
export async function shareBetInChat(userId: string, fixtureId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("fixture_id", fixtureId), Q.equal("user_id", userId), Q.equal("status", "open"), Q.limit(20)]);
  if (!legs.length) return { ok: false, error: "You have no open bet on this match." };
  const bet = await get<BetRow>("bets", legs[legs.length - 1]!.bet_id);
  if (!bet || bet.status !== "open") return { ok: false, error: "You have no open bet on this match." };
  const all = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bet.$id)]);
  const booking = await createBooking(userId, all.filter((l) => l.status === "open").map((l) => l.selection_id)).catch(() => null);
  const text = `🎟 My bet: ${all.length > 1 ? `${all.length}-pick accumulator` : all[0]!.label} at odds ${(bet.odds / 100).toFixed(2)}${booking?.ok ? ` · booking code ${booking.code}` : ""}`;
  const u = await get<{ name: string; chat_muted: boolean | null }>("users", userId);
  if (u?.chat_muted) return { ok: false, error: "You can't post in match chat." };
  await create("match_chat", newId(), { fixture_id: fixtureId, user_id: userId, name: (u?.name ?? "Member").split(" ")[0]!.slice(0, 40), text: text.slice(0, 300), hidden: false, created_at: nowIso() });
  return { ok: true };
}

/** Admin: remove a message, and optionally mute its author. */
export async function moderateChat(messageId: string, mute: boolean): Promise<{ ok: boolean }> {
  const m = await get<Row0>("match_chat", messageId);
  if (!m) return { ok: false };
  await update("match_chat", messageId, { hidden: true });
  if (mute) await update("users", m.user_id, { chat_muted: true });
  return { ok: true };
}
