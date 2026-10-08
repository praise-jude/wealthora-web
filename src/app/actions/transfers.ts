"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, isRateLimited, recordLoginAttempt, requireUser } from "@/server/auth";
import { transact } from "@/server/appwrite";
import { getSettings } from "@/server/settings";
import { lookupWallet, sendMoney } from "@/server/transfers";

export type SendState = { error?: string; success?: string; confirm?: { code: string; name: string; amount: string; note: string } } | undefined;

/** Two steps: check the Wallet ID (shows whose it is), then send with the password. */
export async function sendMoneyAction(_prev: SendState, form: FormData): Promise<SendState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { error: "Sending money isn't available right now." };
  const code = String(form.get("code") ?? "").slice(0, 20);
  const amountText = String(form.get("amount") ?? "").replace(/[,\s₦]/g, "");
  const note = String(form.get("note") ?? "").slice(0, 100);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amountText)) return { error: "Enter the amount, for example 2000." };
  const found = await lookupWallet(code, user.id);
  if (!found.ok) return { error: found.error };
  const password = String(form.get("password") ?? "");
  if (!password) return { confirm: { code: found.code, name: found.name, amount: amountText, note } };
  const ip = await clientIp();
  if (await isRateLimited(user.email, ip)) return { error: "Too many wrong passwords. Please wait 15 minutes and try again." };
  const r = await sendMoney(user.id, found.code, Math.round(Number(amountText) * 100), password, note, { max: cfg.transferMax * 100, daily: cfg.transferDaily * 100, turnoverPct: cfg.withdrawTurnoverPct });
  if (!r.ok) {
    if (r.error.includes("password")) await recordLoginAttempt(user.email, ip, false);
    return { error: r.error, confirm: r.error.includes("password") ? { code: found.code, name: found.name, amount: amountText, note } : undefined };
  }
  await transact([auditOp({ actor: user, action: `sent ₦${amountText} to wallet ${found.code} (${r.ref})`, target: r.ref, ip })]).catch(() => {});
  revalidatePath("/dashboard", "layout");
  return { success: r.message };
}
