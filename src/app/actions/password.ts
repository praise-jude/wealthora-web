"use server";

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { passwordProblem } from "@/lib/password";
import { site } from "@/lib/site";
import { count, create, get, isConflict, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, currentSessionId, findUserByEmail, isRateLimited, recordLoginAttempt, requireUser, revokeSessionOps, rotateSession } from "@/server/auth";
import { mailConfigured, resetEmail, sendMail } from "@/server/mail";
import { hashPassword, verifyPassword } from "@/server/password";

export type PasswordState = { error?: string; success?: string } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESET_MINUTES = 30;
const MAX_REQUESTS_PER_EMAIL_HOUR = 3;
const MAX_REQUESTS_PER_IP_HOUR = 10;

// 128 bits of SHA-256 (Appwrite row ids max 36 chars). The raw token is never stored.
const tokenId = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);

type UserRow = { email: string; name: string; password_hash: string; disabled: boolean | null };

// ---------------------------------------------------------------------------------------------------------------
// Change password (signed in)
// ---------------------------------------------------------------------------------------------------------------
export async function changePassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const user = await requireUser();
  const current = String(form.get("current") ?? "");
  const next = String(form.get("next") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (!current || !next) return { error: "Fill in all the fields." };
  if (next !== confirm) return { error: "The new passwords don't match." };
  const problem = passwordProblem(next, { email: user.email, name: user.name });
  if (problem) return { error: problem };
  if (next === current) return { error: "Your new password must be different from the current one." };

  const ip = await clientIp();
  // Guessing the current password is rate-limited exactly like signing in.
  if (await isRateLimited(user.email, ip)) return { error: "Too many failed attempts. Please wait 15 minutes and try again." };

  const row = await get<UserRow>("users", user.id);
  if (!row) return { error: "Account not found." };
  const ok = verifyPassword(current, row.password_hash);
  await recordLoginAttempt(user.email, ip, ok);
  if (!ok) return { error: "Your current password is incorrect." };

  const keep = await currentSessionId();
  const revoke = await revokeSessionOps(user.id, keep);
  await transact([
    op.update("users", user.id, { password_hash: hashPassword(next) }),
    op.create("notifications", newId(), {
      user_id: user.id, title: "Password changed", body: "Your password was changed and other devices were signed out. If this wasn't you, reset your password now and contact support.",
      read_at: null, created_at: nowIso(),
    }),
    auditOp({ actor: user, action: "changed their password", target: user.id, ip }),
    ...revoke,
  ]);
  // A new session token for this device too, so an old copied cookie stops working.
  await rotateSession(user.id).catch(() => {});
  return { success: `Password updated. ${revoke.length ? `${revoke.length} other device${revoke.length > 1 ? "s were" : " was"} signed out.` : "No other devices were signed in."}` };
}

// ---------------------------------------------------------------------------------------------------------------
// Forgot password: request a link
// ---------------------------------------------------------------------------------------------------------------
const GENERIC = "If an account exists for that email, we've sent a password reset link. It's valid for 30 minutes. Check your spam folder too.";

export async function requestPasswordReset(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address." };

  const ip = await clientIp();
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  const [byEmail, byIp] = await Promise.all([
    count("reset_requests", [Q.equal("email", email), Q.gt("created_at", hourAgo)]),
    ip ? count("reset_requests", [Q.equal("ip", ip), Q.gt("created_at", hourAgo)]) : Promise.resolve(0),
  ]);
  // Every request (known or unknown email) is recorded, so limits and responses are identical for both.
  await create("reset_requests", newId(), { email, ip, created_at: nowIso() });
  if (byEmail >= MAX_REQUESTS_PER_EMAIL_HOUR || byIp >= MAX_REQUESTS_PER_IP_HOUR) return { success: GENERIC };

  const user = await findUserByEmail(email);
  if (user && !user.disabled) {
    const token = randomBytes(32).toString("base64url");
    await create("password_resets", tokenId(token), {
      user_id: user.$id, expires_at: new Date(Date.now() + RESET_MINUTES * 60_000).toISOString(), used: false, ip, created_at: nowIso(),
    });
    const link = `${site.url}/reset-password?token=${token}`;
    const mail = resetEmail(user.name, link, RESET_MINUTES, `${site.supportEmail}`, site.url);
    if (mailConfigured()) {
      await sendMail({ ...mail, to: email });
    } else {
      console.warn("[password reset] Email is not configured (SMTP_*), so no email was sent for", email);
      // Testing only: print the link. Never enable MAIL_LOG_LINKS in production.
      if (process.env.MAIL_LOG_LINKS === "true") console.warn(`[password reset] LINK for ${email}: ${link}`);
    }
  }
  return { success: GENERIC };
}

// ---------------------------------------------------------------------------------------------------------------
// Reset password: set a new one with the link's token
// ---------------------------------------------------------------------------------------------------------------
export async function checkResetToken(token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false;
  const row = await get<{ expires_at: string; used: boolean | null }>("password_resets", tokenId(token));
  return !!row && !row.used && new Date(row.expires_at).getTime() > Date.now();
}

export async function resetPassword(_prev: PasswordState, form: FormData): Promise<PasswordState> {
  const token = String(form.get("token") ?? "");
  const next = String(form.get("next") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const BAD_LINK = "This reset link is invalid or has expired. Request a new one.";
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { error: BAD_LINK };
  if (next !== confirm) return { error: "The new passwords don't match." };

  const id = tokenId(token);
  const ip = await clientIp();
  return withLock(`pwreset:${id}`, async (): Promise<PasswordState> => {
    const reset = await get<{ user_id: string; expires_at: string; used: boolean | null }>("password_resets", id);
    if (!reset || reset.used || new Date(reset.expires_at).getTime() <= Date.now()) return { error: BAD_LINK };
    const user = await get<UserRow>("users", reset.user_id);
    if (!user || user.disabled) return { error: BAD_LINK };

    const problem = passwordProblem(next, { email: user.email, name: user.name });
    if (problem) return { error: problem };

    const revoke = await revokeSessionOps(reset.user_id);
    try {
      await transact([
        op.update("password_resets", id, { used: true }),
        op.update("users", reset.user_id, { password_hash: hashPassword(next) }),
        op.create("notifications", newId(), {
          user_id: reset.user_id, title: "Password reset", body: "Your password was reset with an emailed link and every device was signed out. If this wasn't you, contact support immediately.",
          read_at: null, created_at: nowIso(),
        }),
        auditOp({ actor: { id: reset.user_id, name: user.name, role: "user" }, action: "reset their password using an emailed link", target: reset.user_id, ip }, `pr${id}`),
        ...revoke,
      ]);
    } catch (e) {
      if (isConflict(e)) return { error: BAD_LINK };
      throw e;
    }
    redirect("/sign-in?reset=1");
  });
}
