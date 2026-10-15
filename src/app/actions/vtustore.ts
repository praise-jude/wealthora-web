"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { placeStoreOrder, saveStore, settleStoreOrder } from "@/server/vtustore";

type R = { ok: true; message: string } | { ok: false; error: string };

export async function saveStoreAction(input: { slug: string; brand: string; whatsapp: string; bankName: string; bankAccount: string; accountName: string; markupPct: string }): Promise<R> {
  const user = await requireUser();
  const r = await saveStore(user.id, { ...input, markupPct: Number(input.markupPct) });
  if (!r.ok) return r;
  await audit({ actor: user, action: `saved the VTU store /s/${r.slug}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/reseller");
  revalidatePath(`/s/${r.slug}`);
  return { ok: true, message: `Saved. Your store is at /s/${r.slug}.` };
}

/** Public: a customer orders on a store page (no account needed; they pay the store owner directly). */
export async function placeStoreOrderAction(slug: string, input: { kind: string; phone: string; amount?: string; variation?: string }): Promise<{ ok: true; id: string; price: number; label: string } | { ok: false; error: string }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) || null;
  return placeStoreOrder(String(slug).slice(0, 30), { kind: String(input?.kind ?? ""), phone: String(input?.phone ?? ""), amountNaira: Number(String(input?.amount ?? "").replace(/[,\s₦]/g, "")), variation: input?.variation ? String(input.variation).slice(0, 60) : undefined }, ip);
}

export async function settleStoreOrderAction(id: string, action: "deliver" | "cancel"): Promise<R> {
  const user = await requireUser();
  if (action !== "deliver" && action !== "cancel") return { ok: false, error: "Unknown action." };
  const cfg = await getSettings();
  const r = await settleStoreOrder(user.id, String(id).slice(0, 40), action, cfg.resellerDiscountPct);
  if (r.ok) await audit({ actor: user, action: `${action === "deliver" ? "delivered" : "cancelled"} a VTU store order`, target: String(id), ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/reseller");
  return r;
}
