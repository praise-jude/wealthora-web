"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { aiOff, gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { buyPro } from "@/server/tipspro";

export async function buyProAction(plan: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if ((await aiOff("tips")) || (await gameOff("tips-pro"))) return { ok: false, error: "AI Tips Pro isn't on sale right now." };
  const cfg = await getSettings();
  const r = await buyPro(user.id, String(plan), { week: cfg.proWeekPrice * 100, month: cfg.proMonthPrice * 100 });
  if (!r.ok) return r;
  await audit({ actor: user, action: `bought AI Tips Pro (${plan})`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tips-pro");
  revalidatePath("/tips");
  return { ok: true, message: r.message };
}
