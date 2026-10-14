"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { first, Q } from "@/server/appwrite";
import { BILL_MAX, payBill, variations, verifyCustomer, type PayResult, type Variation } from "@/server/bills";
import { apiAccount } from "@/server/apiplatform";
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
  // The owner (super admin) can test bills without playing deposits through; every other account follows Admin → Settings.
  const owner = user.role === "super_admin";
  if (cfg.billsKyc && !owner) {
    const kyc = await first<{ status: string }>("kyc_submissions", [Q.equal("user_id", user.id), Q.desc("created_at")]);
    if (kyc?.status !== "verified") return { ok: false, error: "Verify your identity (KYC) in your Profile before paying bills." };
  }
  const r = await payBill(
    user.id,
    { service: input.service, target: String(input.target ?? ""), amount, variation: input.variation ?? null, meterType: input.meterType, phone: input.phone ?? user.phone },
    owner ? 0 : cfg.billsTurnoverPct,
    // Approved resellers (bills businesses) get their own limits and the reseller discount on airtime and data.
    await apiAccount(user.id).then(
      (a) => (a.bills ? { max: a.billsMax, daily: a.billsDaily, discountPct: cfg.resellerDiscountPct } : { max: BILL_MAX, daily: cfg.billsDailyMax * 100 }),
      () => ({ max: BILL_MAX, daily: cfg.billsDailyMax * 100 }),
    ),
  );
  if (r.ok) await audit({ actor: user, action: `paid ${input.service} for ${String(input.target).slice(0, 20)} (${r.status})${owner ? " [owner: play-through rule skipped]" : ""}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/bills");
  return r;
}
