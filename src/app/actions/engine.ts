"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { setEngineModes } from "@/server/engine";

export async function saveEngineModes(value: string, weight: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const admin = await requireAdmin("settings.manage");
  if (!["auto", "on", "off"].includes(value) || !["auto", "0", "10", "20", "30", "40"].includes(weight)) return { ok: false, error: "Pick an option for both." };
  await setEngineModes(value, weight);
  await audit({ actor: admin, action: `prediction engine: value picks ${value}, model share ${weight === "auto" ? "auto" : `${weight}%`}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/developer");
  return { ok: true, message: "Saved. Match pages, AI Tips and the API use it within a few minutes." };
}
