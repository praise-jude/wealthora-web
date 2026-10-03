/**
 * Create or promote an admin account in Appwrite.
 *
 *   ADMIN_PASSWORD='a-long-password' npm run create-admin -- you@company.com "Your Name" [role]
 *
 * role: super_admin (default) | finance_admin | kyc_admin | investment_admin | support_admin
 * The password is read from ADMIN_PASSWORD so it doesn't end up in shell history.
 */
import "./load-env.ts";
import { randomBytes } from "node:crypto";
import { create, first, newId, nowIso, Q, remove, list, update } from "../src/server/appwrite.ts";
import { hashPassword } from "../src/server/password.ts";

const ROLES = ["super_admin", "finance_admin", "kyc_admin", "investment_admin", "support_admin"];
const [emailArg, name, role = "super_admin"] = process.argv.slice(2);
const password = process.env.ADMIN_PASSWORD ?? "";

function fail(msg: string): never {
  console.error(`Error: ${msg}`);
  process.exit(1);
}

if (!emailArg || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailArg)) fail('Usage: ADMIN_PASSWORD=... npm run create-admin -- <email> "<name>" [role]');
if (!name || name.trim().length < 2) fail("Give the admin's full name.");
if (!ROLES.includes(role)) fail(`Role must be one of: ${ROLES.join(", ")}`);
if (password.length < 12) fail("Set ADMIN_PASSWORD to at least 12 characters.");

const email = emailArg.toLowerCase();
const hash = hashPassword(password);
const existing = await first("users", [Q.equal("email", email)]);

if (existing) {
  await update("users", existing.$id, { name: name.trim(), role, password_hash: hash, disabled: false });
  // Sign the account out everywhere.
  const { rows } = await list("sessions", [Q.equal("user_id", existing.$id), Q.limit(100), Q.select([])]);
  await Promise.all(rows.map((r) => remove("sessions", r.$id)));
} else {
  await create("users", newId(), {
    email, name: name.trim(), password_hash: hash, role, referral_code: `WEALTH-ADM${randomBytes(2).toString("hex").toUpperCase()}`,
    referred_by: null, currency: "NGN", disabled: false, created_at: nowIso(),
  });
}
await create("audit_log", newId(), {
  actor_id: null, actor_label: "System", action: `${existing ? "updated" : "created"} admin account ${email} with role ${role} (CLI)`,
  target: email, reason: null, ip: null, created_at: nowIso(),
});
console.log(`${existing ? "Updated" : "Created"} ${role} ${email}`);
