import "server-only";
import { getSettings } from "./settings";
import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { count, create, first, forget, get, list, newId, nowIso, op, Q, remove, ttl } from "./appwrite";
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
};

// 128 bits of the SHA-256 (Appwrite row ids max 36 chars). The raw token is never stored.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex").slice(0, 32);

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
  if (!user || user.disabled) return null;
  return {
    id: user.$id,
    number: user.$sequence,
    email: user.email,
    name: user.name,
    role: user.role,
    referralCode: user.referral_code,
    currency: user.currency ?? "NGN",
    phone: user.phone ?? null,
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
  if (!can(user.role, permission)) redirect("/admin");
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
