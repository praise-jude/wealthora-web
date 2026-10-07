"use server";

import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { get, newId, nowIso, op, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, findUserByEmail, requireAdmin } from "@/server/auth";
import type { FreeBetRow } from "@/server/betting";
import { checkCampaign, freeBetOps } from "@/server/promos";

export type PromoState = { error?: string; success?: string } | undefined;

/** Give one member a free bet. Needs rewards.manage and a reason; the member is notified and it is audit-logged. */
export async function giveFreeBet(_prev: PromoState, form: FormData): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const amountText = String(form.get("amount") ?? "").replace(/[,₦\s]/g, "");
  const oddsText = String(form.get("minOdds") ?? "").trim();
  const days = Number(form.get("days"));
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^\d{1,7}$/.test(amountText) || Number(amountText) < 100 || Number(amountText) > 1_000_000) return { error: "Enter the free bet amount in naira, between 100 and 1,000,000." };
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(oddsText) || Number(oddsText) < 1.01 || Number(oddsText) > 100) return { error: "Enter the minimum total odds, for example 1.50." };
  if (!Number.isInteger(days) || days < 1 || days > 365) return { error: "Choose how many days it lasts (1 to 365)." };
  if (reason.length < 5 || reason.length > 200) return { error: "Say why you're giving it (5–200 characters). It's stored in the audit log." };
  const member = email ? await findUserByEmail(email) : null;
  if (!member) return { error: "No member has that email address." };
  if (member.disabled) return { error: "That account is suspended." };
  if (member.$id === admin.id) return { error: "You can't give yourself a free bet." };

  const amount = Number(amountText) * 100;
  await transact([
    ...freeBetOps({ userId: member.$id, amount, minOdds: Math.round(Number(oddsText) * 100), days, source: "admin", note: reason, grantedBy: admin.id }),
    auditOp({ actor: admin, action: `gave ${member.email} a ${formatMoney(amount / 100)} free bet (min odds ${oddsText}, ${days} days)`, target: member.$id, reason, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/rewards");
  return { success: `${member.name} now has a ${formatMoney(amount / 100)} free bet.` };
}

/** Take back a free bet that hasn't been used yet. */
export async function cancelFreeBet(id: string): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  if (typeof id !== "string" || !/^[a-zA-Z0-9]{1,40}$/.test(id)) return { error: "Free bet not found." };
  const fb = await get<FreeBetRow>("free_bets", id);
  if (!fb) return { error: "Free bet not found." };
  if (fb.status !== "available") return { error: `This free bet is already ${fb.status}.` };
  await transact([
    op.update("free_bets", id, { status: "cancelled" }),
    auditOp({ actor: admin, action: `cancelled an unused ${formatMoney(fb.amount / 100)} free bet`, target: fb.user_id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/rewards");
  return { success: "Cancelled." };
}

const nairaToKobo = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").replace(/[,₦\s]/g, "");
  return /^\d{1,9}$/.test(t) ? Number(t) * 100 : NaN;
};

/** Start a deposit bonus campaign. Dates are entered in Nigeria time. */
export async function createCampaignAction(_prev: PromoState, form: FormData): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  const lagos = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(v)) ? `${String(v)}:00+01:00` : "");
  const odds = Math.round(Number(String(form.get("minOdds") ?? "").trim()) * 100);
  const checked = checkCampaign({
    name: String(form.get("name") ?? ""),
    kind: String(form.get("kind") ?? ""),
    percent: Number(form.get("percent")),
    maxBonus: nairaToKobo(form.get("maxBonus")),
    minDeposit: nairaToKobo(form.get("minDeposit")),
    minOdds: odds,
    days: Number(form.get("days")),
    perMember: Number(form.get("perMember") || 1),
    startsAt: lagos(form.get("startsAt")),
    endsAt: lagos(form.get("endsAt")),
  });
  if ("error" in checked) return { error: checked.error };
  const id = newId();
  await transact([
    op.create("bonus_campaigns", id, { ...checked.row, active: true, created_by: admin.id, created_at: nowIso() }),
    auditOp({ actor: admin, action: `started deposit bonus "${checked.row.name}": ${checked.row.percent}% up to ${formatMoney(checked.row.max_bonus / 100)} (${checked.row.kind})`, target: id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/rewards");
  revalidatePath("/dashboard/wallet");
  revalidatePath("/");
  return { success: "Campaign saved. Qualifying deposits get the bonus as a free bet straight after they are credited." };
}

/** Stop a campaign early. Free bets already given stay valid. */
export async function endCampaignAction(id: string): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  const c = await get<{ name: string; active: boolean | null }>("bonus_campaigns", String(id).slice(0, 40));
  if (!c) return { error: "That campaign wasn't found." };
  if (!c.active) return { success: "It was already stopped." };
  await transact([op.update("bonus_campaigns", c.$id, { active: false }), auditOp({ actor: admin, action: `stopped deposit bonus "${c.name}"`, target: c.$id, ip: await clientIp() })]);
  revalidatePath("/admin/rewards");
  revalidatePath("/dashboard/wallet");
  revalidatePath("/");
  return { success: "Stopped. Free bets already given stay valid until they expire." };
}
