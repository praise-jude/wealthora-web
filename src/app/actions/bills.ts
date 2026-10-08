"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { payBill, variations, verifyCustomer, type PayResult, type Variation } from "@/server/bills";
import { gameBlock } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

const okService = (s: string) => /^[a-z-]{2,30}$/.test(s);

export async function billVariationsAction(service: string): Promise<Variation[]> {
  await requireUser();
  return okService(service) ? variations(service) : [];
}

export async function verifyBillAction(service: string, number: string, meterType: string): Promise<{ ok: true; name: string } | { ok: false; error: string }> {
  await requireUser();
  if (!okService(service)) return { ok: false, error: "Pick a provider." };
  return verifyCustomer(service, String(number ?? "").replace(/\s+/g, ""), meterType);
}

export async function payBillAction(input: { service: string; target: string; amount: string; variation?: string; meterType?: string; phone?: string }): Promise<PayResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  const closed = await gameBlock("bills");
  if (closed) return { ok: false, error: "Airtime and bills are closed for now." };
  if (!okService(String(input?.service ?? ""))) return { ok: false, error: "Pick a network or provider." };
  const amount = Math.round(Number(String(input.amount ?? "").replace(/[,\s₦]/g, "")) * 100) || 0;
  const r = await payBill(user.id, { service: input.service, target: String(input.target ?? ""), amount, variation: input.variation ?? null, meterType: input.meterType, phone: input.phone ?? user.phone }, cfg.withdrawTurnoverPct);
  if (r.ok) await audit({ actor: user, action: `paid ${input.service} for ${String(input.target).slice(0, 20)} (${r.status})`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/bills");
  return r;
}
