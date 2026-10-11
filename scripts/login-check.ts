/**
 * Sign-in triage (read only): shows why an account can't sign in. Changes nothing.
 *   node scripts/login-check.ts you@example.com
 */
import "./load-env.ts";
import { writeFileSync } from "node:fs";
import { list, tableName } from "../src/server/appwrite.ts";
import { sql } from "../src/server/sql.ts";

const log: string[] = [];
try {
  await main();
} catch (e) {
  log.push(`ERROR: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
}
// Always write the file to an absolute path: this runs in shells where stdout is not a terminal.
writeFileSync("c:/Users/user/Desktop/wealthora-bet/web/login-check.txt", log.join("\n") + "\n");

async function main() {
  const emails = process.argv.slice(2).map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!emails.length) {
    log.push("Usage: node scripts/login-check.ts you@example.com");
    return;
  }
  // Same columns the app reads, through the same layer, so the answer matches what sign-in would see.
  const all = await list<{
    id: string; email: string; role: string; disabled: boolean | null; totp_on: boolean | null;
    email_verified: boolean | null; password_hash: string | null; totp_secret: string | null;
  }>("users", [{ method: "limit", values: [5000] }]);
  log.push(`users table (${tableName("users")}): ${all.rows.length} accounts`);
  for (const email of emails) {
    const u = all.rows.find((r) => r.email.toLowerCase() === email);
    if (!u) {
      log.push(`${email}: NO SUCH ACCOUNT`);
      continue;
    }
    const reasons: string[] = [];
    if (u.disabled) reasons.push("account is DISABLED");
    if (!u.password_hash) reasons.push("no usable password hash");
    if (u.totp_on) reasons.push("two-step login is ON (sign-in then needs a 6-digit code)");
    if (u.totp_on && !u.totp_secret) reasons.push("two-step is ON but its secret is missing (cannot be verified at all)");
    log.push(
      `${email}: role=${u.role} disabled=${Boolean(u.disabled)} twoStep=${Boolean(u.totp_on)} ` +
        `passwordSet=${Boolean(u.password_hash)} emailVerified=${String(u.email_verified)}`,
    );
    log.push(`   ${reasons.length ? `BLOCKED BY: ${reasons.join("; ")}` : "nothing on this account blocks sign-in"}`);
  }

  // Recent failures trip a 15-minute lockout at 5 per email, 20 per IP.
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const fails = await sql<{ email: string; n: number }>(
    `SELECT email, COUNT(*)::int AS n FROM ${tableName("login_attempts")} WHERE success = false AND created_at > $1 GROUP BY email ORDER BY n DESC LIMIT 10`,
    [since],
  );
  log.push("", "Failed sign-in attempts in the last 15 minutes (5 per email = locked out):");
  log.push(fails.rows.length ? fails.rows.map((f) => `   ${f.email}: ${f.n}`).join("\n") : "   none");
}


const emails = process.argv.slice(2).map((e) => e.trim().toLowerCase()).filter(Boolean);
if (!emails.length) {
  console.error("Usage: node scripts/login-check.ts you@example.com");
  process.exit(1);
}

const out: string[] = [];
for (const email of emails) {
  const r = await sql<{
    id: string; email: string; role: string; disabled: boolean | null; totp_on: boolean | null;
    email_verified: boolean | null; has_pw: boolean; created_at: string;
  }>(
    `SELECT id, email, role, disabled, totp_on, email_verified, (password_hash IS NOT NULL AND password_hash <> '') AS has_pw, created_at
       FROM ${`"users"`} WHERE email = $1`,
    [email],
  );
  if (!r.rows.length) {
    out.push(`${email}: NO SUCH ACCOUNT`);
    continue;
  }
  for (const u of r.rows) {
    const reasons: string[] = [];
    if (u.disabled) reasons.push("account is DISABLED");
    if (!u.has_pw) reasons.push("no usable password hash");
    if (u.totp_on) reasons.push("two-step login is ON (needs a 6-digit code)");
    out.push(`${email}: role=${u.role} disabled=${Boolean(u.disabled)} twoStep=${Boolean(u.totp_on)} passwordSet=${Boolean(u.has_pw)} emailVerified=${String(u.email_verified)}`);
    out.push(`   ${reasons.length ? `BLOCKED BY: ${reasons.join(", ")}` : "nothing on the account blocks sign-in"}`);
  }
}

// Recent failed attempts, which trip the 15-minute lockout.
const since = new Date(Date.now() - 15 * 60_000).toISOString();
const fails = await sql<{ email: string; n: number }>(
  `SELECT email, COUNT(*)::int AS n FROM ${`"login_attempts"`} WHERE success = false AND created_at > $1 GROUP BY email ORDER BY n DESC LIMIT 10`,
  [since],
);
out.push("", "Failed sign-in attempts in the last 15 minutes (5 per email = locked out):");
out.push(fails.rows.length ? fails.rows.map((f) => `   ${f.email}: ${f.n}`).join("\n") : "   none");

// Writes to a file as well as the console, because this often runs headless where stdout isn't a terminal.
writeFileSync("login-check.txt", out.join("\n") + "\n");
console.log(out.join("\n"));

