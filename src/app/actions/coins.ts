"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { redeem, type RedeemResult } from "@/server/coins";
import { gameBlock } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export async function redeemCoinsAction(key: string): Promise<RedeemResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { ok: false, error: "The shop isn't open right now." };
  const closed = await gameBlock("coins");
  if (closed) return { ok: false, error: closed };
  const r = await redeem(user.id, String(key ?? ""));
  if (r.ok) await audit({ actor: user, action: `swapped Wealth Coins for ${key}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/coins");
  revalidatePath("/dashboard/rewards");
  return r;
}
