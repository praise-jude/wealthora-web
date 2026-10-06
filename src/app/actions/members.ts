"use server";

import { revalidatePath } from "next/cache";
import { passwordProblem } from "@/lib/password";
import { count, get, isConflict, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, findUserByEmail, requireAdmin, revokeSessionOps } from "@/server/auth";
import { hashPassword } from "@/server/password";
import { isAdminRole, type Role } from "@/server/rbac";
import type { UserRow } from "@/server/queries/members";
import { clearTwoStep } from "@/server/twostep";

export type MemberActionState = { error?: string; success?: string } | undefined;

const ID_RE = /^[a-zA-Z0-9]{1,36}$/;
const ADMIN_ROLES: Role[] = ["super_admin", "finance_admin", "kyc_admin", "investment_admin", "support_admin"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function target(form: FormData) {
  const id = String(form.get("id") ?? "");
  if (!ID_RE.test(id)) return null;
  const u = await get<UserRow>("users", id);
  return u ? { id, u } : null;
}

/** Only a super admin may act on another super admin. Nobody can act on themselves in ways that could lock them out. */
function blocked(actor: { id: string; role: Role }, t: { id: string; u: UserRow }, selfAllowed = false): string | null {
  if (!selfAllowed && t.id === actor.id) return "You can't do this to your own account.";
  if (t.u.role === "super_admin" && actor.role !== "super_admin") return "Only a super admin can change another super admin.";
  return null;
}

export async function suspendMember(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("users.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Give a reason (5–300 characters). It's stored in the audit log." };
  const why = blocked(admin, t);
  if (why) return { error: why };
  if (t.u.disabled) return { error: "This account is already suspended." };
  await transact([
    op.update("users", t.id, { disabled: true }),
    ...(await revokeSessionOps(t.id)),
    auditOp({ actor: admin, action: `suspended account ${t.u.email}`, target: t.id, reason, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/users", "layout");
  return { success: "Account suspended. They are signed out everywhere and can't sign in." };
}

export async function reactivateMember(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("users.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Give a reason (5–300 characters). It's stored in the audit log." };
  const why = blocked(admin, t, true);
  if (why) return { error: why };
  if (!t.u.disabled) return { error: "This account isn't suspended." };
  await transact([
    op.update("users", t.id, { disabled: false }),
    op.create("notifications", newId(), { user_id: t.id, title: "Account reactivated", body: "Your account is active again. Welcome back.", read_at: null, created_at: nowIso() }),
    auditOp({ actor: admin, action: `reactivated account ${t.u.email}`, target: t.id, reason, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/users", "layout");
  return { success: "Account reactivated. They can sign in again." };
}

export async function signOutMember(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("users.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const why = blocked(admin, t, true);
  if (why) return { error: why };
  const ops = await revokeSessionOps(t.id);
  if (ops.length === 0) return { success: "They weren't signed in anywhere." };
  await transact([...ops, auditOp({ actor: admin, action: `signed ${t.u.email} out of all devices`, target: t.id, ip: await clientIp() })]);
  revalidatePath("/admin/users", "layout");
  return { success: `Signed out of ${ops.length} device${ops.length > 1 ? "s" : ""}.` };
}

/**
 * Turn off a member's two-step login when they have lost their phone and their recovery codes. Check who they are first
 * (for example against their KYC details): after this, their password alone signs them in. They are signed out everywhere.
 */
export async function resetTwoStep(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("users.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Say how you checked it is really them (5–300 characters). It's stored in the audit log." };
  const why = blocked(admin, t);
  if (why) return { error: why };
  if (t.u.role !== "user" && admin.role !== "super_admin") return { error: "Only a super admin can reset two-step login for an admin account." };
  await clearTwoStep(t.id);
  await transact([
    ...(await revokeSessionOps(t.id)),
    op.create("notifications", newId(), { user_id: t.id, title: "Two-step login was reset", body: "Our team turned off two-step login on your account at your request. Sign in with your password and set it up again in Settings. If you didn't ask for this, contact support now.", read_at: null, created_at: nowIso() }),
    auditOp({ actor: admin, action: `reset two-step login for ${t.u.email}`, target: t.id, reason, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/users", "layout");
  return { success: "Two-step login is off for this account and they have been signed out. Ask them to set it up again." };
}

export async function renameMember(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("users.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 100) return { error: "Enter a name (2–100 characters)." };
  const why = blocked(admin, t, true);
  if (why) return { error: why };
  if (name === t.u.name) return { success: "That's already their name." };
  await transact([
    op.update("users", t.id, { name }),
    auditOp({ actor: admin, action: `renamed ${t.u.email}: "${t.u.name}" → "${name}"`, target: t.id, ip: await clientIp() }),
  ]);
  revalidatePath("/admin/users", "layout");
  return { success: "Name updated." };
}

/** Super admin only. Changes a member's role (member ⇄ the admin roles). They are signed out so the new role applies cleanly. */
export async function changeRole(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("roles.manage");
  const t = await target(form);
  if (!t) return { error: "Member not found." };
  const role = String(form.get("role") ?? "") as Role;
  if (role !== "user" && !ADMIN_ROLES.includes(role)) return { error: "Choose a valid role." };
  if (t.id === admin.id) return { error: "You can't change your own role." };
  if (role === t.u.role) return { success: "They already have that role." };

  return withLock("roles", async (): Promise<MemberActionState> => {
    // Never leave the platform without a super admin.
    if (t.u.role === "super_admin" && role !== "super_admin") {
      const supers = await count("users", [Q.equal("role", "super_admin"), Q.equal("disabled", false)]);
      if (supers <= 1) return { error: "This is the last super admin. Promote another one first." };
    }
    await transact([
      op.update("users", t.id, { role }),
      ...(await revokeSessionOps(t.id)),
      auditOp({ actor: admin, action: `changed role of ${t.u.email}: ${t.u.role} → ${role}`, target: t.id, reason: String(form.get("reason") ?? "").trim() || undefined, ip: await clientIp() }),
    ]);
    revalidatePath("/admin", "layout");
    return { success: `Role changed to ${role.replace("_", " ")}. They have been signed out so it applies.` };
  });
}

/** Super admin only. Creates an admin account with a temporary password (they should change it in Settings). */
export async function createAdminAccount(_prev: MemberActionState, form: FormData): Promise<MemberActionState> {
  const admin = await requireAdmin("roles.manage");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const name = String(form.get("name") ?? "").trim().replace(/\s+/g, " ");
  const role = String(form.get("role") ?? "") as Role;
  const password = String(form.get("password") ?? "");
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  if (name.length < 2 || name.length > 100) return { error: "Enter their full name." };
  if (!ADMIN_ROLES.includes(role) || !isAdminRole(role)) return { error: "Choose an admin role." };
  const problem = passwordProblem(password, { email, name });
  if (problem) return { error: problem };
  if (await findUserByEmail(email)) return { error: "An account with this email already exists. Open it under Users and change its role instead." };

  const id = newId();
  const code = `WEALTH-ADM${newId().slice(0, 4).toUpperCase()}`;
  try {
    await transact([
      op.create("users", id, { email, name, password_hash: hashPassword(password), role, referral_code: code, referred_by: null, currency: "NGN", disabled: false, created_at: nowIso() }),
      auditOp({ actor: admin, action: `created ${role.replace("_", " ")} account for ${email}`, target: id, ip: await clientIp() }),
    ]);
  } catch (e) {
    if (isConflict(e)) return { error: "That email or code already exists. Try again." };
    throw e;
  }
  revalidatePath("/admin/roles");
  return { success: `Created. Give ${name} the temporary password privately and ask them to change it in Settings after signing in.` };
}
