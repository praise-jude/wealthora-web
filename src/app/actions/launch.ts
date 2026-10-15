"use server";

import { revalidatePath } from "next/cache";
import { audit, auditOp } from "@/server/audit";
import { openDemoFixtures, voidFixture } from "@/server/betting";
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
  return { ok: true, message: "All real-money betting is OFF. Turn it back ON here (or in Admin → Settings) when ready." };
}

/**
 * Switch real-money betting back on from System Health (the same as ticking it in Admin → Settings): needs the licence
 * confirmation, and any demo fixture still open is cancelled first, because real stakes can't be taken on made-up matches.
 */
export async function resumeBettingAction(licenceConfirmed: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const admin = await requireAdmin("settings.manage");
  if (!licenceConfirmed) return { ok: false, error: "Tick the box confirming you hold the betting licence needed to take real-money bets." };
  const ip = await clientIp();
  let cancelled = 0;
  for (const f of await openDemoFixtures()) {
    const r = await voidFixture(f.$id, (action, target) => auditOp({ actor: admin, action: `${action} · switching to real money`, target, ip }));
    if (!r.ok) return { ok: false, error: `Couldn't cancel the demo fixture ${f.home} v ${f.away}: ${r.error}` };
    cancelled++;
  }
  if (await get("settings", "realBetting")) await update("settings", "realBetting", { value: "true", updated_by: admin.id, updated_at: nowIso() });
  else await create("settings", "realBetting", { value: "true", updated_by: admin.id, updated_at: nowIso() });
  clearSettingsCache();
  await audit({ actor: admin, action: "switched real-money betting ON (System Health)", reason: "licence confirmed", ip }).catch(() => {});
  await notifyAdmins("✅ Real-money betting ON", `${admin.name} switched it on from System Health.`).catch(() => {});
  revalidatePath("/", "layout");
  return { ok: true, message: `Real-money betting is ON.${cancelled ? ` ${cancelled} demo fixture${cancelled === 1 ? "" : "s"} cancelled.` : ""}` };
}
