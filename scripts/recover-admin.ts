/**
 * Recover an admin or member account from the command line, when nobody can sign in.
 *
 *   ADMIN_PASSWORD='a-long-new-password' node scripts/recover-admin.ts you@example.com [--clear-2fa] [--recover-2fa]
 *
 * What it does, and only what you ask for:
 *  --set-password (default when ADMIN_PASSWORD is set): set a new password hash, using the same hashing as the app.
 *  --clear-2fa:   turn two-step login off and forget the secret, writing the same four columns the admin
 *                 "reset two-step" button writes (totp_on, totp_secret, totp_last, totp_codes).
 *  --recover-2fa: leave two-step on but print eight fresh recovery codes, so you can sign in with a code and then
 *                 set the authenticator app up again. Prefer this to --clear-2fa if you still have the app.
 *  --enable:      clear the `disabled` flag, for an account an admin had switched off.
 *  (nothing)      with no flags it only reports the state and changes nothing.
 *
 * Sessions are signed out everywhere on any change, so nothing stale survives. Prints to a file as well as the console,
 * because this is usually run in a shell where stdout is not a terminal. A Neon write can take a few seconds, so give it
 * a generous timeout (e.g. `timeout 60 node ...`); a shell that kills it mid-write will still have committed the UPDATE.
 */
import "./load-env.ts";
import { writeFileSync } from "node:fs";
import { first, list, Q, remove, update } from "../src/server/appwrite.ts";
import { hashPassword } from "../src/server/password.ts";
import { passwordProblem } from "../src/lib/password.ts";
import { regenerateRecoveryCodes } from "../src/server/twostep.ts";

const OUT = "c:/Users/user/Desktop/wealthora-bet/web/recover-admin.txt";
const log: string[] = [];

// Flush on every escape hatch, so a crash or hard exit still leaves a trace we can read.
const flush = () => { try { writeFileSync(OUT, log.join("\n") + "\n"); } catch { /* keep going */ } };
process.on("exit", flush);
process.on("unhandledRejection", (e) => { log.push(`UNHANDLED REJECTION: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`); flush(); process.exitCode = 1; });
process.on("uncaughtException", (e) => { log.push(`UNCAUGHT EXCEPTION: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`); flush(); process.exitCode = 1; });


async function main() {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase();
  const clear2fa = args.includes("--clear-2fa");
  const recover2fa = args.includes("--recover-2fa");
  const enable = args.includes("--enable");
  const password = process.env.ADMIN_PASSWORD ?? "";
  const wantPassword = args.includes("--set-password") || (Boolean(password) && !args.includes("--no-password"));
  const nothing = !clear2fa && !recover2fa && !enable && !wantPassword;

  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    log.push("Usage: ADMIN_PASSWORD='new-password' node scripts/recover-admin.ts you@example.com [--clear-2fa|--recover-2fa] [--enable]");
    return;
  }

  const u = await first<{
    id: string; email: string; role: string; disabled: boolean | null; totp_on: boolean | null;
    password_hash: string | null; totp_secret: string | null; totp_codes: string | null;
  }>("users", [Q.equal("email", email)]);
  if (!u) {
    log.push(`No account with the email ${email}. Nothing changed.`);
    log.push("Check the spelling (a common one is gmail.com vs mail.com), or create the admin with `npm run create-admin`.");
    return;
  }
  const id = (u as { $id?: string; id?: string }).$id ?? (u as { id: string }).id;
  log.push(`Account ${email}: role=${u.role} disabled=${Boolean(u.disabled)} twoStep=${Boolean(u.totp_on)} passwordSet=${Boolean(u.password_hash)}`);
  flush();
  if (nothing) {
    log.push("", "No changes requested. Pass --clear-2fa or --recover-2fa for two-step login, --enable for a disabled account,");
    log.push("and ADMIN_PASSWORD to set a new password. See the comment at the top of this script.");
    return;
  }

  const changes: string[] = [];
  if (wantPassword) {
    const problem = passwordProblem(password, { email, name: "" });
    if (problem) {
      log.push(`Not changing the password: ${problem}`);
    } else {
      await update("users", id, { password_hash: hashPassword(password) });
      changes.push("set a new password");
    }
  }
  if (enable && u.disabled) {
    await update("users", id, { disabled: false });
    changes.push("re-enabled the account");
  }
  if (clear2fa && u.totp_on) {
    // Same fields clearTwoStep clears (totp_on, totp_secret, totp_last, totp_codes). We write them straight here
    // rather than calling clearTwoStep, because that takes a database advisory lock which can stall on a pooled
    // connection during a recovery, and we are already the only writer in this one-off script.
    await update("users", id, { totp_on: false, totp_secret: null, totp_last: null, totp_codes: null });
    log.push("   -> wrote totp_on=false");
    flush();
    changes.push("turned two-step login off (secret and recovery codes discarded)");
  }
  if (recover2fa && u.totp_on) {
    const codes = await regenerateRecoveryCodes(id);
    changes.push("issued eight fresh recovery codes");
    log.push("", "Recovery codes — each works once, then sign in and set your authenticator app up again:");
    for (const c of codes) log.push(`   ${c}`);
  }

  // Sign out everywhere, so a stale session can never outlive a recovery.
  const { rows: sessions } = await list("sessions", [Q.equal("user_id", id), Q.limit(500), Q.select([])]);
  await Promise.all(sessions.map((s) => remove("sessions", s.$id)));
  log.push("", `Signed out on ${sessions.length} device${sessions.length === 1 ? "" : "s"}.`);
  log.push(changes.length ? `Done: ${changes.join("; ")}.` : "Nothing needed changing.");
  if (wantPassword && !changes.some((c) => c.includes("password"))) log.push("(Password was not changed: see the message above.)");
  log.push(`Try signing in now: ${changes.includes("turned two-step login off (secret and recovery codes discarded)") ? "email + new password, no code." : "email + password."}`);
}

try {
  await main();
} catch (e) {
  log.push(`ERROR: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
}
const text = log.join("\n") + "\n";
writeFileSync(OUT, text);
console.log(text);