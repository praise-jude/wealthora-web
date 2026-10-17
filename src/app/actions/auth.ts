"use server";

import { randomInt } from "node:crypto";
import { formatMoney } from "@/lib/format";
import { alertAdmins } from "@/server/telegram";
import { normalizePhone } from "@/lib/phone";
import { marketFromPhone } from "@/lib/regions";
import { redirect } from "next/navigation";
import { count, create, isConflict, first, get, newId, nowIso, op, Q, transact, update } from "@/server/appwrite";
import { audit, auditOp } from "@/server/audit";
import { blockedTestAccount, clientIp, clearChallenge, createChallenge, createSession, destroySession, findUserByEmail, isRateLimited, MAX_CODE_ATTEMPTS, readChallenge, recordLoginAttempt } from "@/server/auth";
import { sendEmailCheck } from "@/server/emailverify";
import { site } from "@/lib/site";
import { checkSecondFactor } from "@/server/twostep";
import { passwordProblem } from "@/lib/password";
import { hashPassword, UNUSABLE_HASH, verifyPassword } from "@/server/password";
import { isAdminRole, type Role } from "@/server/rbac";
import { getSettings } from "@/server/settings";

export type AuthState = { error?: string; fields?: Record<string, string> } | undefined;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Only allow same-site relative redirects. */
function safeNext(next: FormDataEntryValue | null): string | null {
  const s = typeof next === "string" ? next : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : null;
}

export async function signIn(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const fields = { email };
  if (!EMAIL_RE.test(email) || !password) return { error: "Enter your email and password.", fields };

  const ip = await clientIp();
  if (await isRateLimited(email, ip)) {
    alertAdmins("Sign-in blocked", `Too many failed attempts for ${email}`);
    return { error: "Too many failed attempts. Please wait 15 minutes and try again.", fields };
  }

  const user = await findUserByEmail(email);
  // Always run a hash comparison so response time doesn't reveal whether the email exists.
  const ok = verifyPassword(password, user?.password_hash ?? UNUSABLE_HASH) && !!user && !user.disabled && !blockedTestAccount(email);
  await recordLoginAttempt(email, ip, ok);
  if (!ok || !user) return { error: "Email or password is incorrect.", fields };

  // Two-step login: the password alone doesn't sign this account in. Ask for the code on the next screen.
  if (user.totp_on) {
    await createChallenge(user.$id);
    const next = safeNext(form.get("next"));
    redirect(next ? `/sign-in/verify?next=${encodeURIComponent(next)}` : "/sign-in/verify");
  }

  await createSession(user.$id);
  await audit({ actor: { id: user.$id, name: user.name, role: user.role }, action: isAdminRole(user.role) ? "signed in to Admin Centre" : "signed in", ip });
  redirect(safeNext(form.get("next")) ?? (isAdminRole(user.role) ? "/admin" : user.agent ? "/agent" : "/dashboard"));
}

async function newReferralCode(name: string): Promise<string> {
  const stem = name.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase().padEnd(3, "X");
  for (;;) {
    const code = `WEALTH-${stem}${randomInt(10, 100)}`;
    if (!(await first("users", [Q.equal("referral_code", code)]))) return code;
  }
}

export async function signUp(_prev: AuthState, form: FormData): Promise<AuthState> {
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const referral = String(form.get("referral") ?? "").trim().toUpperCase();
  const phoneRaw = String(form.get("phone") ?? "");
  const fields = { name, email, referral, phone: phoneRaw };

  const cfg = await getSettings();
  if (cfg.maintenanceMode) return { error: cfg.maintenanceMessage || "Wealthora Bet is being updated right now. Please try again shortly.", fields };
  if (!cfg.signupsOpen) return { error: "New registrations are paused for a short while. Please check back soon, or contact support.", fields };
  if (name.length < 2 || name.length > 100) return { error: "Enter your full name as shown on your ID.", fields };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", fields };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: "Enter a valid phone number. Nigerian numbers like 0801 234 5678 work as they are; otherwise start with + and your country code.", fields };
  if (await first("users", [Q.equal("phone", phone)])) return { error: "That phone number is already used by another account. Sign in instead, or use a different number.", fields };
  const problem = passwordProblem(password, { email, name });
  if (problem) return { error: problem, fields };
  if (form.get("adult") !== "on") return { error: "You must confirm that you are 18 or older to open an account.", fields };
  if (form.get("terms") !== "on") return { error: "Please accept the Terms and Privacy policy.", fields };
  const exists = "An account with this email already exists. Try signing in.";
  if (await findUserByEmail(email)) return { error: exists, fields };

  let referredBy: string | null = null;
  if (referral) {
    const r = await first("users", [Q.equal("referral_code", referral)]);
    if (!r) return { error: "That referral code isn't valid. Check it or leave it blank.", fields };
    referredBy = r.$id;
  }

  const ip = await clientIp();
  // One internet connection can open at most 5 accounts an hour and 15 a day, so bots can't farm welcome bonuses.
  if (ip) {
    const key = `signup:${ip}`;
    const [hour, day] = await Promise.all([
      count("login_attempts", [Q.equal("email", key), Q.gt("created_at", new Date(Date.now() - 3_600_000).toISOString())]),
      count("login_attempts", [Q.equal("email", key), Q.gt("created_at", new Date(Date.now() - 86_400_000).toISOString())]),
    ]);
    if (hour >= 5 || day >= 15) {
      alertAdmins("Sign-ups blocked", `Too many new accounts from one connection (${ip}).`);
      return { error: "Too many accounts have been opened from this connection. Please try again later, or contact support.", fields };
    }
  }
  const id = newId();
  const now = nowIso();
  try {
    // Account, welcome notification and audit entry commit together. The unique email index rejects duplicates.
    await transact([
      op.create("users", id, {
        email,
        name,
        password_hash: hashPassword(password),
        role: "user",
        referral_code: await newReferralCode(name),
        referred_by: referredBy,
        phone,
        // Ghana (+233) and Kenya (+254) numbers mark the member's country; everyone else is in Nigeria.
        country: marketFromPhone(phone),
        currency: "NGN",
        disabled: false,
        email_verified: false,
        created_at: now,
      }),
      ...(cfg.signupBonus > 0
        ? [
            // Deterministic id: a member can only ever get this bonus once.
            op.create("ledger_entries", `sb${id}`, {
              user_id: id, wallet: "reward", amount: cfg.signupBonus * 100, kind: "promo", status: "completed", ref: `BON-${id.slice(0, 8).toUpperCase()}`,
              description: "Welcome bonus", provider: null, created_at: now,
            }),
          ]
        : []),
      op.create("notifications", newId(), {
        user_id: id, title: "Welcome to Wealthora Bet",
        body: `${cfg.signupBonus > 0 ? `We added ${formatMoney(cfg.signupBonus)} to your Reward wallet as a welcome bonus. ` : ""}Verify your identity so your withdrawals can be paid. 18+ only. Please bet responsibly.`,
        read_at: null, created_at: now,
      }),
      auditOp({ actor: null, action: `new member signed up: ${name} (${email})${referredBy ? " via a referral" : ""}`, target: id, ip }),
    ]);
  } catch (e) {
    if (isConflict(e)) return { error: exists, fields };
    throw e;
  }

  if (ip) await create("login_attempts", newId(), { email: `signup:${ip}`, ip, success: true, created_at: nowIso() }).catch(() => {});
  await createSession(id);
  // Email confirmation link (withdrawals and sending money wait for it). A failure here never blocks the sign-up.
  await sendEmailCheck(id, site.url).catch(() => null);
  redirect("/dashboard");
}

/** Second step of signing in: the 6-digit code from the authenticator app, or a recovery code. Five tries, then start again. */
export async function verifySignInCode(_prev: AuthState, form: FormData): Promise<AuthState> {
  const code = String(form.get("code") ?? "").trim();
  const challenge = await readChallenge();
  if (!challenge) {
    await clearChallenge();
    redirect("/sign-in?expired=1");
  }
  const user = await get<{ email: string; name: string; role: Role; disabled: boolean | null; agent: boolean | null }>("users", challenge.userId);
  if (!user || user.disabled) {
    await clearChallenge(challenge.id);
    redirect("/sign-in");
  }
  const ip = await clientIp();
  const ok = code.length > 0 && (await checkSecondFactor(challenge.userId, code));
  await recordLoginAttempt(user.email, ip, ok);
  if (!ok) {
    const attempts = challenge.attempts + 1;
    await update("login_challenges", challenge.id, { attempts }).catch(() => {});
    if (attempts >= MAX_CODE_ATTEMPTS) {
      await clearChallenge(challenge.id);
      alertAdmins("Sign-in blocked", `Too many wrong two-step codes for ${user.email}`);
      redirect("/sign-in?expired=1");
    }
    return { error: `That code isn't right. Enter the newest 6-digit code from your authenticator app, or one of your recovery codes. ${MAX_CODE_ATTEMPTS - attempts} ${MAX_CODE_ATTEMPTS - attempts === 1 ? "try" : "tries"} left.` };
  }
  await clearChallenge(challenge.id);
  await createSession(challenge.userId);
  await audit({ actor: { id: challenge.userId, name: user.name, role: user.role }, action: isAdminRole(user.role) ? "signed in to Admin Centre (two-step)" : "signed in (two-step)", ip });
  redirect(safeNext(form.get("next")) ?? (isAdminRole(user.role) ? "/admin" : user.agent ? "/agent" : "/dashboard"));
}

export async function signOut() {
  await destroySession();
  redirect("/");
}
