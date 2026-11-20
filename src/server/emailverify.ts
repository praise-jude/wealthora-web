/**
 * Email confirmation for new members. At sign-up we email a one-time link (valid 24 hours); opening it marks the address as
 * confirmed. Until then the member can play, but can't withdraw or send money to another member, so a mistyped or someone
 * else's address can't hold real money. Only accounts that started unconfirmed (users.email_verified = false) are held back,
 * and only while email sending is set up (with no mail service there is no way to confirm, so nothing is held back).
 *
 * The link token is never stored: only its SHA-256 (the row id), like password-reset links. Every link sent works for its full 24
 * hours and can be opened more than once: an older email still works after "Send the link again", and a mail app or link scanner
 * opening it first doesn't use it up.
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHash, randomBytes } from "node:crypto";
import { get, list, nowIso, op, Q, remove, transact, update } from "./appwrite.ts";
import { mailConfigured, sendMail } from "./mail.ts";

const HOURS = 24;
const RESEND_GAP_MS = 2 * 60_000;
const hashToken = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 40);
type Row = { user_id: string; expires_at: string; created_at: string };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Does this member still have to confirm their email before withdrawing or sending money? */
export async function emailCheckPending(userId: string): Promise<boolean> {
  if (!mailConfigured()) return false;
  const u = await get<{ email_verified: boolean | null }>("users", userId);
  return u?.email_verified === false;
}

/** Email a confirmation link. Returns why not when it can't (sent too recently, mail not set up, already confirmed). */
export async function sendEmailCheck(userId: string, siteUrl: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!mailConfigured()) return { ok: false, error: "Email isn't set up on the site yet." };
  const u = await get<{ email: string; name: string; email_verified: boolean | null }>("users", userId);
  if (!u) return { ok: false, error: "Account not found." };
  if (u.email_verified !== false) return { ok: false, error: "Your email is already confirmed." };
  const { rows } = await list<Row>("email_checks", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(5)]);
  if (rows[0] && Date.now() - Date.parse(rows[0].created_at) < RESEND_GAP_MS) return { ok: false, error: "We just sent one. Give it a couple of minutes and check your spam folder." };
  const token = randomBytes(32).toString("base64url");
  const at = nowIso();
  // Earlier links keep working until they expire; only expired ones are cleared.
  await transact([
    ...rows.filter((r) => Date.parse(r.expires_at) <= Date.now()).map((r) => op.delete("email_checks", r.$id)),
    op.create("email_checks", hashToken(token), { user_id: userId, expires_at: new Date(Date.now() + HOURS * 3_600_000).toISOString(), created_at: at }),
  ]);
  const link = `${siteUrl}/verify-email?t=${token}`;
  const first = u.name.split(" ")[0] || "there";
  const sent = await sendMail({
    to: u.email,
    subject: "Confirm your email for Wealthora Bet",
    text: `Hi ${first},\n\nPlease confirm this is your email address by opening this link (valid for ${HOURS} hours):\n${link}\n\nIf you didn't open a Wealthora Bet account, ignore this email.\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.5">
  <div style="background:#000;padding:16px 22px;border-radius:8px 8px 0 0;color:#fff;font-weight:800;letter-spacing:.12em">WEALTHORA <span style="color:#ff9300">BET</span></div>
  <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;padding:22px">
    <p>Hi ${esc(first)}, please confirm this is your email address.</p>
    <p style="margin:22px 0"><a href="${esc(link)}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:11px 22px;display:inline-block">Confirm my email</a></p>
    <p style="font-size:12px;color:#6b7280">The link works for ${HOURS} hours. If you didn't open a Wealthora Bet account, ignore this email.</p>
  </div></div>`,
  }).catch(() => false);
  return sent ? { ok: true } : { ok: false, error: "We couldn't send the email just now. Please try again in a few minutes." };
}

/** Open a confirmation link. Returns the member's id when it worked. */
export async function confirmEmail(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const id = hashToken(token);
  const row = await get<Row>("email_checks", id);
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    await remove("email_checks", id).catch(() => {});
    return null;
  }
  // Kept until it expires, so opening it again (or a scanner opening it first) still says "confirmed".
  await update("users", row.user_id, { email_verified: true });
  return row.user_id;
}
