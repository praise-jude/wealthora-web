"use server";

import { revalidatePath } from "next/cache";
import QRCode from "qrcode";
import { get, newId, nowIso, op, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, currentSessionId, isRateLimited, recordLoginAttempt, refreshCurrentUser, requireUser, revokeSessionOps, rotateSession } from "@/server/auth";
import { verifyPassword } from "@/server/password";
import { beginEnrolment, checkSecondFactor, clearTwoStep, confirmEnrolment, regenerateRecoveryCodes } from "@/server/twostep";

export type TwoStepState =
  | { error?: string; success?: string; setup?: { secret: string; qr: string }; recoveryCodes?: string[] }
  | undefined;

const WAIT = "Too many failed attempts. Please wait 15 minutes and try again.";

/** Step 1: check the password, then show the QR code to scan. Nothing is switched on until a code from the app is entered. */
export async function startTwoStep(_prev: TwoStepState, form: FormData): Promise<TwoStepState> {
  const user = await requireUser();
  const ip = await clientIp();
  if (await isRateLimited(user.email, ip)) return { error: WAIT };
  const row = await get<{ password_hash: string }>("users", user.id);
  const ok = Boolean(row) && verifyPassword(String(form.get("password") ?? ""), row!.password_hash);
  await recordLoginAttempt(user.email, ip, ok);
  if (!ok) return { error: "Your password is incorrect." };
  const r = await beginEnrolment(user.id);
  if (!r.ok) return { error: r.error };
  return { setup: { secret: r.secret, qr: await QRCode.toDataURL(r.url, { margin: 1, width: 400, errorCorrectionLevel: "M" }) } };
}

/** Step 2: the first code from the app switches two-step login on and returns the recovery codes (shown once). */
export async function confirmTwoStep(_prev: TwoStepState, form: FormData): Promise<TwoStepState> {
  const user = await requireUser();
  const r = await confirmEnrolment(user.id, String(form.get("code") ?? ""));
  if (!r.ok) return { error: r.error };
  const now = nowIso();
  await transact([
    op.create("notifications", newId(), { user_id: user.id, title: "Two-step login is on", body: "From now on, signing in needs your password and a code from your authenticator app. If this wasn't you, contact support now.", read_at: null, created_at: now }),
    auditOp({ actor: user, action: "turned on two-step login", target: user.id, ip: await clientIp() }),
    // Other devices signed in with only the password are signed out; this one gets a fresh session token.
    ...(await revokeSessionOps(user.id, await currentSessionId())),
  ]);
  await rotateSession(user.id).catch(() => {});
  await refreshCurrentUser();
  // No page refresh here: the card must keep showing the recovery codes until the member says they saved them.
  return { success: "Two-step login is on.", recoveryCodes: r.recoveryCodes };
}

async function codeOk(user: { id: string; email: string }, form: FormData): Promise<string | null> {
  const ip = await clientIp();
  if (await isRateLimited(user.email, ip)) return WAIT;
  const ok = await checkSecondFactor(user.id, String(form.get("code") ?? ""));
  await recordLoginAttempt(user.email, ip, ok);
  return ok ? null : "That code isn't right. Enter the newest code from your authenticator app, or a recovery code.";
}

/** New recovery codes (the old ones stop working). Needs a current code. */
export async function newRecoveryCodes(_prev: TwoStepState, form: FormData): Promise<TwoStepState> {
  const user = await requireUser();
  if (!user.twoStep) return { error: "Two-step login isn't on." };
  const problem = await codeOk(user, form);
  if (problem) return { error: problem };
  const codes = await regenerateRecoveryCodes(user.id);
  await transact([auditOp({ actor: user, action: "made new two-step recovery codes", target: user.id, ip: await clientIp() })]);
  return { success: "New recovery codes made. The old ones no longer work.", recoveryCodes: codes };
}

/** Turn two-step login off. Needs a current code (or a recovery code). */
export async function turnOffTwoStep(_prev: TwoStepState, form: FormData): Promise<TwoStepState> {
  const user = await requireUser();
  if (!user.twoStep) return { error: "Two-step login isn't on." };
  const problem = await codeOk(user, form);
  if (problem) return { error: problem };
  await clearTwoStep(user.id);
  await transact([
    op.create("notifications", newId(), { user_id: user.id, title: "Two-step login was turned off", body: "Signing in now needs only your password. If this wasn't you, change your password and contact support now.", read_at: null, created_at: nowIso() }),
    auditOp({ actor: user, action: "turned off two-step login", target: user.id, ip: await clientIp() }),
  ]);
  await refreshCurrentUser();
  revalidatePath("/dashboard", "layout");
  return { success: "Two-step login is off." };
}
