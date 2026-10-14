"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { buyTickets, checkIn, saveEvent, setEventStatus } from "@/server/eventtickets";
import { gameBlock } from "@/server/gamecontrols";

type R = { ok: true; message: string } | { ok: false; error: string };

export async function buyTicketsAction(eventId: string, typeKey: string, qty: number): Promise<R> {
  const user = await requireUser();
  if (await gameBlock("events")) return { ok: false, error: "Ticket sales are closed for now." };
  const r = await buyTickets(user.id, String(eventId).slice(0, 40), String(typeKey).slice(0, 20), Number(qty));
  if (!r.ok) return r;
  await audit({ actor: user, action: `bought ${r.codes.length} event ticket(s)`, target: String(eventId), ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tickets");
  return { ok: true, message: `Done! Your ticket code${r.codes.length === 1 ? "" : "s"}: ${r.codes.join(", ")}. They're in Dashboard → Events & Tickets.` };
}

export async function saveEventAction(input: { id?: string; title: string; venue: string; city: string; startsAt: string; description: string; image: string; types: string }): Promise<R> {
  const admin = await requireAdmin("content.manage");
  const r = await saveEvent({ ...input, id: input.id || undefined });
  if (!r.ok) return r;
  await audit({ actor: admin, action: `${input.id ? "updated" : "created"} the event "${String(input.title).slice(0, 60)}"`, target: r.id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/events");
  revalidatePath("/events");
  return { ok: true, message: input.id ? "Event updated." : "Event created and on sale." };
}

export async function setEventStatusAction(id: string, status: "on_sale" | "closed" | "cancelled"): Promise<R> {
  const admin = await requireAdmin("content.manage");
  if (!["on_sale", "closed", "cancelled"].includes(status)) return { ok: false, error: "Unknown status." };
  const r = await setEventStatus(String(id), status);
  if (!r.ok) return r;
  await audit({ actor: admin, action: `set an event to ${status}${status === "cancelled" ? ` (${r.refunded} tickets refunded)` : ""}`, target: String(id), ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/events");
  revalidatePath("/events");
  return { ok: true, message: status === "cancelled" ? `Event cancelled: ${r.refunded} ticket${r.refunded === 1 ? "" : "s"} refunded.` : status === "closed" ? "Sales stopped." : "Back on sale." };
}

export async function checkInAction(code: string): Promise<R> {
  const admin = await requireAdmin("content.manage");
  const r = await checkIn(String(code ?? ""));
  if (r.ok) await audit({ actor: admin, action: `checked in ticket ${String(code).toUpperCase().slice(0, 8)}`, ip: await clientIp() }).catch(() => {});
  return r.ok ? { ok: true, message: r.text } : r;
}
