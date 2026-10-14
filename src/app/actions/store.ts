"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { gameBlock } from "@/server/gamecontrols";
import { placeOrder, saveProduct, setOrderStatus } from "@/server/store";
import { notifyAdmins } from "@/server/telegram";

type R = { ok: true; message: string } | { ok: false; error: string };

export async function placeOrderAction(productId: string, qty: number, address: string, phone: string): Promise<R> {
  const user = await requireUser();
  if (await gameBlock("store")) return { ok: false, error: "The store is closed for now." };
  const r = await placeOrder(user.id, String(productId).slice(0, 40), Number(qty), String(address ?? ""), String(phone ?? ""));
  if (!r.ok) return r;
  await audit({ actor: user, action: "placed a store order", target: r.id, ip: await clientIp() }).catch(() => {});
  await notifyAdmins("New store order", `${user.name}: ${qty} item(s). Ship it from Admin → Store.`).catch(() => {});
  revalidatePath("/dashboard/store");
  return { ok: true, message: "Order placed! We'll tell you when it ships." };
}

export async function saveProductAction(input: { id?: string; name: string; description: string; price: string; stock: string; image: string; active: boolean }): Promise<R> {
  const admin = await requireAdmin("content.manage");
  const r = await saveProduct({ ...input, id: input.id || undefined, price: Number(String(input.price).replace(/[,\s₦]/g, "")), stock: Number(input.stock) });
  if (!r.ok) return r;
  await audit({ actor: admin, action: `${input.id ? "updated" : "added"} the store product "${String(input.name).slice(0, 60)}"`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/store");
  revalidatePath("/dashboard/store");
  return { ok: true, message: input.id ? "Product updated." : "Product added." };
}

export async function setOrderStatusAction(id: string, status: "shipped" | "delivered" | "cancelled", note: string): Promise<R> {
  const admin = await requireAdmin("content.manage");
  if (!["shipped", "delivered", "cancelled"].includes(status)) return { ok: false, error: "Unknown status." };
  const r = await setOrderStatus(String(id), status, String(note ?? ""));
  if (!r.ok) return r;
  await audit({ actor: admin, action: `marked a store order ${status}`, target: String(id), ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/store");
  return { ok: true, message: status === "cancelled" ? "Order cancelled and refunded." : `Order marked ${status}.` };
}
