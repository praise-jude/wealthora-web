"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, isRateLimited, recordLoginAttempt, requireUser } from "@/server/auth";
import { emailCheckPending } from "@/server/emailverify";
import { checkSecondFactor } from "@/server/twostep";
import { isAdminRole } from "@/server/rbac";
import { transact } from "@/server/appwrite";
import { getSettings } from "@/server/settings";
import { lookupWallet, sendMoney } from "@/server/transfers";

export type SendState = { error?: string; success?: string; confirm?: { code: string; name: string; amount: string; note: string } } | undefined;

/** Two steps: check the Wallet ID (shows whose it is), then send with the password. */
export async function sendMoneyAction(_prev: SendState, form: FormData): Promise<SendState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting && !cfg.transfersWhilePaused) return { error: "Sending money isn't available right now." };
  if (await emailCheckPending(user.id)) return { error: "Confirm your email first: open the link we emailed you (or press “Send the link again” at the top of the page)." };
  const code = String(form.get("code") ?? "").slice(0, 20);
  const amountText = String(form.get("amount") ?? "").replace(/[,\s₦]/g, "");
  const note = String(form.get("note") ?? "").slice(0, 100);
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amountText)) return { error: "Enter the amount, for example 2000." };
  const found = await lookupWallet(code, user.id);
  if (!found.ok) return { error: found.error };
  const password = String(form.get("password") ?? "");
  const again = { confirm: { code: found.code, name: found.name, amount: amountText, note } };
  // An admin sends without limits, so a stolen admin password alone must never be enough: two-step login is required.
  if (isAdminRole(user.role) && !user.twoStep) return { error: "Admins must turn on two-step login (Settings → Two-step login) before sending money." };
  if (!password) return again;
  const ip = await clientIp();
  if (await isRateLimited(user.email, ip)) return { error: "Too many wrong passwords. Please wait 15 minutes and try again." };
  if (user.twoStep) {
    const ok = await checkSecondFactor(user.id, String(form.get("totp") ?? ""));
    if (!ok) {
      await recordLoginAttempt(user.email, ip, false);
      return { error: "Enter the newest 6-digit code from your authenticator app.", ...again };
    }
  }
  const r = await sendMoney(user.id, found.code, Math.round(Number(amountText) * 100), password, note, { max: cfg.transferMax * 100, daily: cfg.transferDaily * 100, turnoverPct: cfg.withdrawTurnoverPct });
  if (!r.ok) {
    if (r.error.includes("password")) await recordLoginAttempt(user.email, ip, false);
    return { error: r.error, confirm: r.error.includes("password") ? { code: found.code, name: found.name, amount: amountText, note } : undefined };
  }
  await transact([auditOp({ actor: user, action: `sent ₦${amountText} to wallet ${found.code} (${r.ref})`, target: r.ref, ip })]).catch(() => {});
  revalidatePath("/dashboard", "layout");
  return { success: r.message };
}
