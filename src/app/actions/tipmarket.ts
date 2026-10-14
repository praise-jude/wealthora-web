"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { gameBlock } from "@/server/gamecontrols";
import { buyTip, createPaidTip, type Leg } from "@/server/tipmarket";

type R<T = object> = ({ ok: true; message: string } & T) | { ok: false; error: string };

export async function sellTipAction(input: { selectionIds: string[]; title: string; note: string; price: string }): Promise<R> {
  const user = await requireUser();
  if (await gameBlock("tipmarket")) return { ok: false, error: "The tip marketplace is closed for now." };
  const r = await createPaidTip(user.id, { selectionIds: Array.isArray(input?.selectionIds) ? input.selectionIds : [], title: String(input?.title ?? ""), note: String(input?.note ?? ""), priceNaira: Number(String(input?.price ?? "").replace(/[,\s₦]/g, "")) });
  if (!r.ok) return r;
  await audit({ actor: user, action: `put a tipster slip on sale (₦${input.price})`, target: r.id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tip-market");
  return { ok: true, message: "Your slip is on sale. Buyers see your record and the price; the picks stay hidden until they buy or the first match starts." };
}

export async function buyTipAction(tipId: string): Promise<R<{ legs?: Leg[] }>> {
  const user = await requireUser();
  if (await gameBlock("tipmarket")) return { ok: false, error: "The tip marketplace is closed for now." };
  const cfg = await getSettings();
  const r = await buyTip(user.id, String(tipId).slice(0, 40), cfg.tipMarketCutPct);
  if (!r.ok) return r;
  await audit({ actor: user, action: "bought a tipster slip", target: String(tipId), ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tip-market");
  return { ok: true, message: "Bought! Here are the picks. Load them into your slip if you want to bet them.", legs: r.legs };
}
