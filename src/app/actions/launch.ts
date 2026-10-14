"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { create, get, nowIso, update } from "@/server/appwrite";
import { clientIp, requireAdmin } from "@/server/auth";
import { clearSettingsCache } from "@/server/settings";
import { notifyAdmins } from "@/server/telegram";

/**
 * Panic button: stop all real-money betting at once (the same as unticking Real-money betting in Admin → Settings). Members can
 * still log in, withdraw and cash out; turning betting back on goes through Settings, with the licence confirmation.
 */
export async function pauseBettingAction(reason: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const admin = await requireAdmin("settings.manage");
  const why = String(reason ?? "").trim().slice(0, 300);
  if (why.length < 3) return { ok: false, error: "Say why you're pausing (it goes in the audit log)." };
  if (await get("settings", "realBetting")) await update("settings", "realBetting", { value: "false", updated_by: admin.id, updated_at: nowIso() });
  else await create("settings", "realBetting", { value: "false", updated_by: admin.id, updated_at: nowIso() });
  clearSettingsCache();
  await audit({ actor: admin, action: "PAUSED all real-money betting (panic button)", reason: why, ip: await clientIp() }).catch(() => {});
  await notifyAdmins("⛔ Real-money betting PAUSED", `${admin.name}: ${why}`).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: true, message: "All real-money betting is paused. Turn it back on in Admin → Settings when ready." };
}
