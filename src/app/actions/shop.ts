"use server";

import { turnoverBlock } from "@/server/turnover";
import { revalidatePath } from "next/cache";
import { formatDateTime } from "@/lib/format";
import { auditOp } from "@/server/audit";
import { clientIp, isRateLimited, recordLoginAttempt, requireAgent, requireUser, type SessionUser } from "@/server/auth";
import { kycOf } from "@/server/queries/dashboard";
import { getSettings } from "@/server/settings";
import { cancelCashRequest, createCashRequest, fundCustomer, redeemCashCode, registerCustomer, type AuditFn, type ShopLimits } from "@/server/shop";
import { checkSecondFactor } from "@/server/twostep";

export type ShopState = { error?: string; success?: string } | undefined;

const auditAs = (actor: SessionUser, ip: string | null): AuditFn => (action, target) => auditOp({ actor, action, target, ip });
const limits = async (): Promise<ShopLimits> => {
  const cfg = await getSettings();
  return { maxTransfer: cfg.agentMaxTransfer * 100, dailyTransfer: cfg.agentDailyTransfer * 100 };
};
const kobo = (text: FormDataEntryValue | null): number | null => {
  const t = String(text ?? "").replace(/[,₦\s]/g, "");
  return /^\d{1,9}(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : null;
};
const refreshAgent = () => revalidatePath("/agent", "layout");

/** Agent: the customer paid cash, move the same amount from the agent's wallet to theirs. */
export async function fundCustomerAction(_prev: ShopState, form: FormData): Promise<ShopState> {
  const agent = await requireAgent();
  const amount = kobo(form.get("amount"));
  if (amount === null) return { error: "Enter the amount in naira, for example 5000." };
  if (form.get("cash") !== "on") return { error: "Tick the box to confirm you have received the cash." };
  const r = await fundCustomer(agent.id, String(form.get("customer") ?? ""), amount, await limits(), auditAs(agent, await clientIp()));
  if (!r.ok) return { error: r.error };
  refreshAgent();
  return { success: r.message };
}

export type RegisterState = { error?: string; created?: { name: string; email: string; password: string } } | undefined;

/** Agent: open an account for a customer at the counter. The temporary password is shown once. */
export async function registerCustomerAction(_prev: RegisterState, form: FormData): Promise<RegisterState> {
  const agent = await requireAgent();
  const cfg = await getSettings();
  if (cfg.maintenanceMode || !cfg.signupsOpen) return { error: "New registrations are paused at the moment." };
  if (form.get("adult") !== "on") return { error: "Confirm that the customer is 18 or older and accepts the Terms." };
  const r = await registerCustomer(agent.id, { name: String(form.get("name") ?? ""), phone: String(form.get("phone") ?? ""), email: String(form.get("email") ?? "") }, auditAs(agent, await clientIp()));
  if (!r.ok) return { error: r.error };
  refreshAgent();
  return { created: { name: r.name, email: r.email, password: r.password } };
}

/** Agent: the customer shows a cash code; accept it, then hand over the cash. */
export async function redeemCashAction(_prev: ShopState, form: FormData): Promise<ShopState> {
  const agent = await requireAgent();
  const r = await redeemCashCode(agent.id, String(form.get("customer") ?? ""), String(form.get("code") ?? ""), auditAs(agent, await clientIp()));
  refreshAgent();
  return r.ok ? { success: r.message } : { error: r.error };
}

export type CashCodeState = { error?: string; success?: string; code?: string; expires?: string } | undefined;

/** Customer: make a code to collect cash from their agent. Same checks as a bank withdrawal: verified identity, and a two-step code when that is on. */
export async function createCashCodeAction(_prev: CashCodeState, form: FormData): Promise<CashCodeState> {
  const user = await requireUser();
  const amount = kobo(form.get("amount"));
  if (amount === null) return { error: "Enter the amount in naira, for example 5000." };
  if ((await kycOf(user.id)).status !== "verified") return { error: "Cash collection unlocks once your identity is verified. Complete verification from your Profile." };
  const notPlayed = await turnoverBlock(user.id, (await getSettings()).withdrawTurnoverPct);
  if (notPlayed) return { error: notPlayed };
  const ip = await clientIp();
  if (user.twoStep) {
    if (await isRateLimited(user.email, ip)) return { error: "Too many wrong codes. Please wait 15 minutes and try again." };
    const ok = await checkSecondFactor(user.id, String(form.get("code") ?? ""));
    await recordLoginAttempt(user.email, ip, ok);
    if (!ok) return { error: "Enter the newest 6-digit code from your authenticator app to confirm." };
  }
  const r = await createCashRequest(user.id, amount, await limits(), auditAs(user, ip));
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard", "layout");
  return { code: r.code, expires: formatDateTime(r.expiresAt) };
}

export async function cancelCashCodeAction(): Promise<CashCodeState> {
  const user = await requireUser();
  const r = await cancelCashRequest(user.id);
  revalidatePath("/dashboard", "layout");
  return r.ok ? { success: r.message } : { error: r.error };
}
