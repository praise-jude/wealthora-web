import "server-only";
import { randomInt } from "node:crypto";
import { first, get, listAll, newId, nowIso, op, Q, transact, update, withLock } from "./appwrite";
import { realBalance } from "./betting";

/**
 * Event tickets: admins list events (match screenings, viewing centres, concerts, comedy) with ticket types and how many of
 * each; members buy from their Funding wallet and get a ticket code (shown as a QR code) that staff check at the door
 * (Admin → Events → Check in). Selling is under a lock per event, so a ticket type can never sell more than it has.
 * Cancelling an event refunds every unused ticket to the buyer's wallet, once.
 */
export type TicketType = { key: string; name: string; price: number; qty: number; sold: number };
type EventRow = { title: string; venue: string; city: string; starts_at: string; description: string | null; image: string | null; status: string; types: string; created_at: string };
type TicketRow = { event_id: string; user_id: string; type_key: string; type_name: string; price: number; code: string; status: string; created_at: string; used_at: string | null };
export type EventView = { id: string; title: string; venue: string; city: string; startsAt: string; description: string | null; image: string | null; status: string; types: TicketType[] };
export type TicketView = { id: string; eventId: string; event: string; venue: string; startsAt: string; type: string; price: number; code: string; status: string };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const types = (raw: string): TicketType[] => {
  try {
    return JSON.parse(raw) as TicketType[];
  } catch {
    return [];
  }
};
const view = (r: EventRow & { $id: string }): EventView => ({ id: r.$id, title: r.title, venue: r.venue, city: r.city, startsAt: r.starts_at, description: r.description, image: r.image, status: r.status, types: types(r.types) });
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ticketCode = () => Array.from({ length: 8 }, () => ALPHA[randomInt(ALPHA.length)]).join("");

/** Events still on sale, soonest first. */
export async function upcomingEvents(now = Date.now()): Promise<EventView[]> {
  return (await listAll<EventRow>("events", [Q.equal("status", "on_sale"), Q.gt("starts_at", new Date(now).toISOString()), Q.asc("starts_at"), Q.limit(100)])).map(view);
}
export async function allEvents(): Promise<EventView[]> {
  return (await listAll<EventRow>("events", [Q.desc("starts_at"), Q.limit(100)])).map(view);
}
export async function eventById(id: string): Promise<EventView | null> {
  const r = await get<EventRow>("events", id).catch(() => null);
  return r ? view({ ...r, $id: id }) : null;
}

/** Admin: create or update an event. Ticket types: "Regular 2000 100" lines (name, price in naira, how many). */
export async function saveEvent(input: { id?: string; title: string; venue: string; city: string; startsAt: string; description: string; image: string; types: string }): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const title = input.title.trim().slice(0, 120), venue = input.venue.trim().slice(0, 120), city = input.city.trim().slice(0, 60);
  if (title.length < 3 || venue.length < 2 || city.length < 2) return { ok: false, error: "Give the event a title, venue and city." };
  const startsAt = Date.parse(input.startsAt);
  if (!Number.isFinite(startsAt)) return { ok: false, error: "Give the date and time it starts." };
  const image = input.image.trim();
  if (image && !/^(\/media\/[A-Za-z0-9]+|https:\/\/[^\s]{4,300})$/.test(image)) return { ok: false, error: "The picture must be an uploaded photo (/media/…) or an https link." };
  const parsed = input.types.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = /^(.{1,40}?)\s+(\d{1,9})\s+(\d{1,6})$/.exec(l);
    return m ? { name: m[1]!.trim(), price: Number(m[2]) * 100, qty: Number(m[3]) } : null;
  });
  if (!parsed.length || parsed.some((t) => !t) || parsed.length > 6) return { ok: false, error: 'Ticket types, one per line: name, price in naira, how many. E.g. "Regular 2000 150".' };
  const old = input.id ? await get<EventRow>("events", input.id).catch(() => null) : null;
  const prev = old ? types(old.types) : [];
  const list: TicketType[] = (parsed as { name: string; price: number; qty: number }[]).map((t, i) => {
    const same = prev.find((p) => p.name.toLowerCase() === t.name.toLowerCase());
    return { key: same?.key ?? `t${i}${newId().slice(0, 4)}`, name: t.name, price: t.price, qty: Math.max(t.qty, same?.sold ?? 0), sold: same?.sold ?? 0 };
  });
  const row = { title, venue, city, starts_at: new Date(startsAt).toISOString(), description: input.description.trim().slice(0, 1500) || null, image: image || null, types: JSON.stringify(list) };
  if (old && input.id) {
    await update("events", input.id, row);
    return { ok: true, id: input.id };
  }
  const id = newId();
  await transact([op.create("events", id, { ...row, status: "on_sale", created_at: nowIso() })]);
  return { ok: true, id };
}

/** Buy 1–10 tickets of one type. */
export async function buyTickets(userId: string, eventId: string, typeKey: string, qty: number): Promise<{ ok: true; codes: string[] } | { ok: false; error: string }> {
  const n = Math.round(qty);
  if (!(n >= 1 && n <= 10)) return { ok: false, error: "Buy 1 to 10 tickets at a time." };
  return withLock(`event:${eventId}`, async () => {
    const e = await get<EventRow>("events", eventId).catch(() => null);
    if (!e || e.status !== "on_sale" || Date.parse(e.starts_at) <= Date.now()) return { ok: false as const, error: "Tickets for this event aren't on sale." };
    const list = types(e.types);
    const t = list.find((x) => x.key === typeKey);
    if (!t) return { ok: false as const, error: "Pick a ticket type." };
    if (t.sold + n > t.qty) return { ok: false as const, error: t.qty - t.sold > 0 ? `Only ${t.qty - t.sold} ${t.name} ticket${t.qty - t.sold === 1 ? "" : "s"} left.` : `${t.name} is sold out.` };
    const total = t.price * n;
    return withLock(`funding:${userId}`, async () => {
      const balance = await realBalance(userId);
      if (balance < total) return { ok: false as const, error: `${n} × ${t.name} costs ${naira(total)}; your wallet has ${naira(balance)}.` };
      const at = nowIso();
      const codes = Array.from({ length: n }, ticketCode);
      t.sold += n;
      await transact([
        ...(total > 0 ? [op.create("ledger_entries", `et${newId()}`, { user_id: userId, wallet: "funding", amount: -total, kind: "event_ticket", status: "completed", ref: `TKT-${codes[0]}`, description: `${n} × ${t.name} · ${e.title}`.slice(0, 290), provider: "events", created_at: at })] : []),
        ...codes.map((code) => op.create("event_tickets", newId(), { event_id: eventId, user_id: userId, type_key: t.key, type_name: t.name, price: t.price, code, status: "valid", created_at: at, used_at: null })),
        op.update("events", eventId, { types: JSON.stringify(list) }),
        op.create("notifications", newId(), { user_id: userId, title: "Your tickets", body: `${n} × ${t.name} for ${e.title}. Show the codes at the door: Dashboard → My tickets.`, read_at: null, created_at: at }),
      ]);
      return { ok: true as const, codes };
    });
  });
}

export async function myTickets(userId: string): Promise<TicketView[]> {
  const rows = await listAll<TicketRow>("event_tickets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(100)]);
  const events = new Map<string, EventView | null>();
  for (const id of new Set(rows.map((r) => r.event_id))) events.set(id, await eventById(id));
  return rows.map((r) => {
    const e = events.get(r.event_id);
    return { id: r.$id, eventId: r.event_id, event: e?.title ?? "Event", venue: e ? `${e.venue}, ${e.city}` : "", startsAt: e?.startsAt ?? r.created_at, type: r.type_name, price: r.price, code: r.code, status: e?.status === "cancelled" && r.status === "valid" ? "refunded" : r.status };
  });
}

/** Door check: a valid ticket is marked used (once). */
export async function checkIn(code: string): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const c = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(c)) return { ok: false, error: "Enter the 8-character ticket code." };
  const t = await first<TicketRow>("event_tickets", [Q.equal("code", c)]);
  if (!t) return { ok: false, error: "No ticket has that code." };
  const e = await eventById(t.event_id);
  if (t.status === "used") return { ok: false, error: `Already used at ${new Date(t.used_at!).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })}.` };
  if (t.status !== "valid" || e?.status === "cancelled") return { ok: false, error: "This ticket was refunded." };
  await update("event_tickets", t.$id, { status: "used", used_at: nowIso() });
  return { ok: true, text: `✅ Valid: ${t.type_name} · ${e?.title ?? ""}` };
}

/** Admin: stop sales, or cancel and refund every unused ticket. */
export async function setEventStatus(eventId: string, status: "on_sale" | "closed" | "cancelled"): Promise<{ ok: true; refunded: number } | { ok: false; error: string }> {
  const e = await get<EventRow>("events", eventId).catch(() => null);
  if (!e) return { ok: false, error: "Unknown event." };
  if (e.status === "cancelled") return { ok: false, error: "This event is already cancelled." };
  await update("events", eventId, { status });
  if (status !== "cancelled") return { ok: true, refunded: 0 };
  const tickets = await listAll<TicketRow>("event_tickets", [Q.equal("event_id", eventId), Q.equal("status", "valid"), Q.limit(10_000)]);
  let refunded = 0;
  for (const t of tickets) {
    if (!t.price) continue;
    await transact([
      op.update("event_tickets", t.$id, { status: "refunded" }),
      op.create("ledger_entries", `etr${t.$id}`, { user_id: t.user_id, wallet: "funding", amount: t.price, kind: "event_refund", status: "completed", ref: `TKT-${t.code}-R`, description: `Refund: ${e.title} was cancelled`.slice(0, 290), provider: "events", created_at: nowIso() }),
      op.create("notifications", newId(), { user_id: t.user_id, title: "Event cancelled: refunded", body: `${e.title} was cancelled, so ${naira(t.price)} for your ${t.type_name} ticket is back in your wallet.`, read_at: null, created_at: nowIso() }),
    ]).then(() => refunded++, () => {});
  }
  return { ok: true, refunded };
}
