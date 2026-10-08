"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { giftFreeBet } from "@/server/gifts";
import { transact } from "@/server/appwrite";
import { getSettings } from "@/server/settings";

export type GiftState = { error?: string; success?: string } | undefined;

/** Send a friend a free bet paid from the member's own wallet. */
export async function giftAction(_prev: GiftState, form: FormData): Promise<GiftState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { error: "Gifting free bets isn't available right now." };
  const to = String(form.get("to") ?? "").slice(0, 254);
  const text = String(form.get("amount") ?? "").replace(/[,\s₦]/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(text)) return { error: "Enter the amount, for example 500." };
  const amount = Math.round(Number(text) * 100);
  const r = await giftFreeBet(user.id, to, amount, { max: cfg.giftMax * 100, daily: cfg.giftDaily * 100, minOdds: cfg.freeBetMinOdds, days: cfg.freeBetDays });
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: user, action: `gifted a ₦${amount / 100} free bet to ${to.slice(0, 80)}`, ip: await clientIp() })]).catch(() => {});
  revalidatePath("/dashboard", "layout");
  return { success: r.message };
}
