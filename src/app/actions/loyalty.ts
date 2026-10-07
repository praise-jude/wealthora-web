"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { claimMission } from "@/server/missions";
import { getSettings } from "@/server/settings";
import { payWeeklyCashback } from "@/server/vip";

export type LoyaltyState = { error?: string; success?: string } | undefined;

export async function claimMissionAction(missionId: string): Promise<LoyaltyState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.missions) return { error: "Missions are switched off at the moment." };
  const r = await claimMission(user.id, String(missionId).slice(0, 20), cfg.realBetting ? "real" : "demo");
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/missions");
  revalidatePath("/dashboard", "layout");
  return { success: r.message };
}

/** Pay last week's VIP cashback. Safe to press again: members already paid this week are skipped. */
export async function payCashbackAction(): Promise<LoyaltyState> {
  const admin = await requireAdmin("rewards.manage");
  const ip = await clientIp();
  const r = await payWeeklyCashback((action, target) => auditOp({ actor: admin, action, target, ip }));
  revalidatePath("/admin/rewards");
  return { success: r.paid ? `Paid ₦${(r.total / 100).toLocaleString("en-US")} cashback to ${r.paid} member${r.paid === 1 ? "" : "s"} for the week of ${r.week}.` : `Nothing to pay for the week of ${r.week} (or it was already paid).` };
}
