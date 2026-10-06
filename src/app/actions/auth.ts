"use server";

import { randomInt } from "node:crypto";
import { formatMoney } from "@/lib/format";
import { alertAdmins } from "@/server/telegram";
import { normalizePhone } from "@/lib/phone";
import { redirect } from "next/navigation";
import { isConflict, first, newId, nowIso, op, Q, transact } from "@/server/appwrite";
import { audit, auditOp } from "@/server/audit";
import { clientIp, createSession, destroySession, findUserByEmail, isRateLimited, recordLoginAttempt } from "@/server/auth";
import { passwordProblem } from "@/lib/password";
import { hashPassword, UNUSABLE_HASH, verifyPassword } from "@/server/password";
import { isAdminRole } from "@/server/rbac";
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
  const ok = verifyPassword(password, user?.password_hash ?? UNUSABLE_HASH) && !!user && !user.disabled;
  await recordLoginAttempt(email, ip, ok);
  if (!ok || !user) return { error: "Email or password is incorrect.", fields };

  await createSession(user.$id);
  await audit({ actor: { id: user.$id, name: user.name, role: user.role }, action: isAdminRole(user.role) ? "signed in to Admin Centre" : "signed in", ip });
  redirect(safeNext(form.get("next")) ?? (isAdminRole(user.role) ? "/admin" : "/dashboard"));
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
        currency: "NGN",
        disabled: false,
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

  await createSession(id);
  redirect("/dashboard");
}

export async function signOut() {
  await destroySession();
  redirect("/");
}
