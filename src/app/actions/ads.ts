"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { AD_SLOTS, bookAd, decideAd, takeDownAd } from "@/server/ads";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { notifyAdmins } from "@/server/telegram";

type R = { ok: true; message: string } | { ok: false; error: string };

export async function bookAdAction(_prev: R | null, form: FormData): Promise<R> {
  const user = await requireUser();
  if (await gameOff("advertise")) return { ok: false, error: "Advert bookings are closed right now." };
  const slot = String(form.get("slot") ?? "");
  const cfg = await getSettings();
  const weekPrice = slot in AD_SLOTS ? cfg[AD_SLOTS[slot as keyof typeof AD_SLOTS].priceKey] * 100 : 0;
  const image = form.get("image");
  const r = await bookAd(
    user.id,
    { business: String(form.get("business") ?? ""), headline: String(form.get("headline") ?? ""), link: String(form.get("link") ?? ""), slot, weeks: Number(form.get("weeks")), image: image instanceof File ? image : null },
    weekPrice,
  );
  if (!r.ok) return r;
  await audit({ actor: user, action: `booked an advert (${slot})`, target: r.id, ip: await clientIp() }).catch(() => {});
  await notifyAdmins("New advert to check", `${user.name} booked and paid for an advert (${slot}). Approve or turn it down in Admin → Adverts.`).catch(() => {});
  revalidatePath("/dashboard/advertise");
  return { ok: true, message: r.message };
}

export async function decideAdAction(id: string, approve: boolean, note: string): Promise<R> {
  const admin = await requireAdmin("content.manage");
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(id))) return { ok: false, error: "Unknown advert." };
  const r = await decideAd(id, Boolean(approve), admin.id, String(note ?? ""));
  if (r.ok) await audit({ actor: admin, action: approve ? "approved an advert" : `turned down an advert: ${String(note).slice(0, 200)}`, target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/ads");
  revalidatePath("/");
  return r;
}

export async function takeDownAdAction(id: string, note: string): Promise<R> {
  const admin = await requireAdmin("content.manage");
  if (!/^[A-Za-z0-9]{1,40}$/.test(String(id))) return { ok: false, error: "Unknown advert." };
  const r = await takeDownAd(id, admin.id, String(note ?? ""));
  if (r.ok) await audit({ actor: admin, action: `took down an advert: ${String(note).slice(0, 200)}`, target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/ads");
  revalidatePath("/");
  return r;
}
