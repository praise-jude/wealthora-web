import "server-only";
import { getSettings } from "./settings";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { count, create, first, forget, get, list, newId, nowIso, op, PREFIX, Q, remove, ttl } from "./appwrite";
import { can, isAdminRole, type Permission, type Role } from "./rbac";

export const SESSION_COOKIE = "wh_session";
const SESSION_DAYS = Number(process.env.SESSION_DAYS ?? 7);

export type SessionUser = {
  id: string;
  /** Appwrite $sequence, shown as USR-<n>. */
  number: string;
  email: string;
  name: string;
  role: Role;
  referralCode: string;
  currency: "NGN";
  phone: string | null;
  /** Two-step login (authenticator app) is switched on for this account. */
  twoStep: boolean;
  /** This member is a shop agent (has the Agent area). */
  agent: boolean;
};

type UserRow = {
  email: string;
  name: string;
  password_hash: string;
  role: Role;
  referral_code: string;
  referred_by: string | null;
  phone?: string | null;
  currency: "NGN" | null;
  disabled: boolean | null;
  created_at: string;
  totp_on?: boolean | null;
  agent?: boolean | null;
};

// 128 bits of the SHA-256 (Appwrite row ids max 36 chars). The raw token is never stored.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);

/**
 * Demo and test accounts (…@wealthora.test, from the seed scripts, with a published password) can never sign in or stay signed in
 * on the live site. They still work on your own computer, on test tables (TABLE_PREFIX) and on the staging copy.
 */
export const blockedTestAccount = (email: string) =>
  process.env.NODE_ENV === "production" && !PREFIX() && process.env.NEXT_PUBLIC_APP_ENV !== "staging" && email.toLowerCase().endsWith("@wealthora.test");

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  const h = await headers();
  await create("sessions", hashToken(token), {
    user_id: userId,
    expires_at: expires.toISOString(),
    ip: await clientIp(),
    user_agent: h.get("user-agent")?.slice(0, 300) ?? null,
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    sameSite: "lax",
    path: "/",
    expires,
  });
  // Opportunistic cleanup of expired sessions (best effort, never blocks sign-in).
  list("sessions", [Q.lt("expires_at", nowIso()), Q.limit(25), Q.select([])])
    .then(({ rows }) => Promise.all(rows.map((r) => remove("sessions", r.$id).catch(() => {}))))
    .catch(() => {});
}

// ---------- Two-step login ----------
// After the password is right, an account with two-step login gets a short-lived "waiting for the code" cookie instead of a
// session. Only when the code is right does it become a session. The row id is the hash of the cookie, like sessions.
export const CHALLENGE_COOKIE = "wh_2fa";
const CHALLENGE_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;

export async function createChallenge(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + CHALLENGE_MINUTES * 60_000);
  await create("login_challenges", hashToken(token), { user_id: userId, expires_at: expires.toISOString(), attempts: 0, ip: await clientIp() });
  (await cookies()).set(CHALLENGE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "true",
    sameSite: "lax",
    path: "/",
    expires,
  });
  list("login_challenges", [Q.lt("expires_at", nowIso()), Q.limit(25), Q.select([])])
    .then(({ rows }) => Promise.all(rows.map((r) => remove("login_challenges", r.$id).catch(() => {}))))
    .catch(() => {});
}

/** The sign-in that is waiting for its code on this browser, or null (none, expired, or too many wrong codes). */
export async function readChallenge(): Promise<{ id: string; userId: string; attempts: number } | null> {
  const token = (await cookies()).get(CHALLENGE_COOKIE)?.value;
  if (!token) return null;
  const row = await get<{ user_id: string; expires_at: string; attempts: number | null }>("login_challenges", hashToken(token));
  if (!row || new Date(row.expires_at).getTime() <= Date.now() || (row.attempts ?? 0) >= MAX_CODE_ATTEMPTS) return null;
  return { id: row.$id, userId: row.user_id, attempts: row.attempts ?? 0 };
}

export async function clearChallenge(id?: string) {
  if (id) await remove("login_challenges", id).catch(() => {});
  (await cookies()).delete(CHALLENGE_COOKIE);
}

/** Row id of this request's session (to keep it when signing out other devices). */
export async function currentSessionId(): Promise<string | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? hashToken(token) : null;
}

/** Ops that delete all of a user's sessions (optionally keeping one). Add to the same transaction as a password change. */
export async function revokeSessionOps(userId: string, exceptId?: string | null) {
  const { rows } = await list("sessions", [Q.equal("user_id", userId), Q.limit(100), Q.select([])]);
  return rows.filter((r) => r.$id !== exceptId).map((r) => op.delete("sessions", r.$id));
}

/** Give this device a new session token and retire the old one (after a password or two-step change), so a copied cookie stops working. */
export async function rotateSession(userId: string) {
  const old = (await cookies()).get(SESSION_COOKIE)?.value;
  await createSession(userId);
  if (old) {
    await remove("sessions", hashToken(old)).catch(() => {});
    forget(`cu:${hashToken(old)}`);
  }
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await remove("sessions", hashToken(token)).catch(() => {});
    forget(`cu:${hashToken(token)}`);
  }
  jar.delete(SESSION_COOKIE);
}

export async function findUserByEmail(email: string) {
  return first<UserRow>("users", [Q.equal("email", email.toLowerCase())]);
}

/** The signed-in user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  // Short memory (20s) so each click is not two database reads. Signing out clears it straight away.
  return ttl(`cu:${hashToken(token)}`, 20_000, () => loadUser(token));
});

async function loadUser(token: string): Promise<SessionUser | null> {
  const session = await get<{ user_id: string; expires_at: string }>("sessions", hashToken(token));
  if (!session || new Date(session.expires_at).getTime() <= Date.now()) return null;
  const user = await get<UserRow>("users", session.user_id);
  if (!user || user.disabled || blockedTestAccount(user.email)) return null;
  return {
    id: user.$id,
    number: user.$sequence,
    email: user.email,
    name: user.name,
    role: user.role,
    referralCode: user.referral_code,
    currency: user.currency ?? "NGN",
    phone: user.phone ?? null,
    twoStep: Boolean(user.totp_on),
    agent: Boolean(user.agent),
  };
}

/** Call after a member changes their own details so the next page shows them straight away. */
export async function refreshCurrentUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) forget(`cu:${hashToken(token)}`);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  // Maintenance mode: members are held on the "back soon" page; admins carry on.
  if (user.role === "user" && (await getSettings().catch(() => null))?.maintenanceMode) redirect("/maintenance");
  return user;
}

/** Admin gate. Non-admins go to their dashboard; admins lacking the permission go to the overview. */
export async function requireAdmin(permission: Permission = "admin.access"): Promise<SessionUser> {
  const user = await requireUser();
  if (!isAdminRole(user.role)) redirect("/dashboard");
  // When the platform requires it, an admin without two-step login is sent to set it up first.
  if (!user.twoStep && (await getSettings().catch(() => null))?.adminTwoStep) redirect("/dashboard/settings?twostep=required#two-step");
  if (!can(user.role, permission)) redirect("/admin");
  return user;
}

/** Agent gate for the Agent area. Members who aren't agents go to the page where they can apply. */
export async function requireAgent(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.agent) redirect("/dashboard/agent");
  return user;
}

// ---------- Brute-force protection ----------
const WINDOW_MIN = 15;
const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;

export async function isRateLimited(email: string, ip: string | null): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MIN * 60_000).toISOString();
  const [byEmail, byIp] = await Promise.all([
    count("login_attempts", [Q.equal("email", email), Q.equal("success", false), Q.gt("created_at", since)]),
    ip ? count("login_attempts", [Q.equal("ip", ip), Q.equal("success", false), Q.gt("created_at", since)]) : Promise.resolve(0),
  ]);
  return byEmail >= MAX_PER_EMAIL || byIp >= MAX_PER_IP;
}

export async function recordLoginAttempt(email: string, ip: string | null, success: boolean) {
  await create("login_attempts", newId(), { email, ip, success, created_at: nowIso() });
}
