"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { aiOff, gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";
import { buyPro, rewardProInviter, setAutoRenew, startProTrial } from "@/server/tipspro";
import { emailCheckPending } from "@/server/emailverify";
import { proJoinLink } from "@/server/prochannel";

export async function buyProAction(plan: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if ((await aiOff("tips")) || (await gameOff("tips-pro"))) return { ok: false, error: "AI Tips Pro isn't on sale right now." };
  const cfg = await getSettings();
  const r = await buyPro(user.id, String(plan), { week: cfg.proWeekPrice * 100, month: cfg.proMonthPrice * 100, quarter: cfg.proQuarterPrice * 100 });
  if (!r.ok) return r;
  if (cfg.proInviteDays > 0) await rewardProInviter(user.id, cfg.proInviteDays);
  await audit({ actor: user, action: `bought AI Tips Pro (${plan})`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tips-pro");
  revalidatePath("/tips");
  return { ok: true, message: r.message };
}

/** Switch AI Tips Pro auto-renewal on or off for the signed-in member. */
export async function setAutoRenewAction(on: boolean): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!(await setAutoRenew(user.id, Boolean(on)))) return { ok: false, error: "Get Pro first; then you can switch auto-renew on." };
  await audit({ actor: user, action: `turned AI Tips Pro auto-renew ${on ? "on" : "off"}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tips-pro");
  return { ok: true, message: on ? "Auto-renew is on. We'll renew from your Funding wallet just before your Pro ends." : "Auto-renew is off. Your Pro ends at the end of the current period." };
}

/** The member's own link to the private Pro Telegram channel (only they can get in with it). */
export async function proJoinLinkAction(): Promise<{ ok: true; link: string } | { ok: false; error: string }> {
  const user = await requireUser();
  return proJoinLink(user.id);
}

/** Start the member's one free AI Tips Pro trial. */
export async function startProTrialAction(): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  if ((await aiOff("tips")) || (await gameOff("tips-pro"))) return { ok: false, error: "AI Tips Pro isn't available right now." };
  if (await emailCheckPending(user.id)) return { ok: false, error: "Confirm your email first (open the link we emailed you), then start your free trial." };
  const r = await startProTrial(user.id, (await getSettings()).proTrialDays);
  if (!r.ok) return r;
  await audit({ actor: user, action: "started the free AI Tips Pro trial", ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/tips-pro");
  revalidatePath("/tips");
  return { ok: true, message: r.message };
}
