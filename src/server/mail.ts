import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outgoing email over SMTP. Works with any provider (Gmail App Password, Resend SMTP, SendGrid, Mailgun, Zoho, …).
 *   SMTP_HOST, SMTP_PORT (465 = TLS, 587 = STARTTLS), SMTP_USER, SMTP_PASS, MAIL_FROM
 * When not configured, sending is skipped (and reported), never faked.
 */
export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter: Transporter | null = null;
function getTransporter(): Transporter {
  if (!transporter) {
    // Settings as pasted into Vercel, forgiving the usual slips: spaces, quote marks, a "NAME=" prefix pasted with the value.
    const clean = (name: string) => (process.env[name] ?? "").trim().replace(/^["']|["']$/g, "").replace(new RegExp(`^${name}=`), "").trim();
    const host = clean("SMTP_HOST");
    const port = Number(clean("SMTP_PORT") || 465);
    // Resend's SMTP username is always "resend"; the password is the API key (re_…).
    const user = /resend/i.test(host) ? "resend" : clean("SMTP_USER");
    const pass = /resend/i.test(host) ? (clean("SMTP_PASS").match(/re_[A-Za-z0-9_]{10,}/)?.[0] ?? clean("SMTP_PASS")) : clean("SMTP_PASS").replace(/\s+/g, "");
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

export type Mail = { to: string; subject: string; text: string; html: string };

/** For Admin → System Health: send one email and return exactly what the mail server said (sent, or why not). */
export async function sendMailDetailed(mail: Mail): Promise<{ ok: boolean; detail: string }> {
  if (!mailConfigured()) return { ok: false, detail: "Email isn't set up: SMTP_HOST, SMTP_USER and SMTP_PASS are needed in the server settings." };
  try {
    const r = await getTransporter().sendMail({ from: process.env.MAIL_FROM || `Wealthora Bet <${process.env.SMTP_USER}>`, ...mail });
    return { ok: true, detail: String(r.response ?? "accepted").slice(0, 200) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const host = (process.env.SMTP_HOST ?? "").toLowerCase();
    const loginHint = host.includes("resend")
      ? " → Resend refused the login: SMTP_USER must be exactly resend and SMTP_PASS your Resend API key (starts re_), with no spaces. Fix them in the server settings, then restart the site."
      : host.includes("zoho")
        ? " → Zoho refused the login: SMTP_USER must be your full Zoho address and SMTP_PASS a Zoho app password. Fix them in the server settings, then restart the site."
        : " → Gmail refused the login: SMTP_USER must be the full Gmail address and SMTP_PASS a 16-letter App Password with no spaces (not your normal password). Make a new App Password if unsure, then redeploy.";
    const hint = /535|Username and Password not accepted|BadCredentials|Authentication credentials invalid/i.test(msg)
      ? loginHint
      : /ETIMEDOUT|ECONNREFUSED|ENOTFOUND/i.test(msg) ? ` → Can't reach the mail server: check SMTP_HOST (${host || "not set"}) and SMTP_PORT (465).` : "";
    return { ok: false, detail: `${msg}${hint}`.slice(0, 500) };
  }
}

/** Returns true if the provider accepted the message. Never throws (callers must not leak failures to the visitor). */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!mailConfigured()) return false;
  try {
    await getTransporter().sendMail({ from: process.env.MAIL_FROM || `Wealthora Bet <${process.env.SMTP_USER}>`, ...mail });
    return true;
  } catch (e) {
    console.error("[mail] send failed:", e instanceof Error ? e.message : e);
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function resetEmail(name: string, link: string, minutes: number, support: string, siteUrl = ""): Omit<Mail, "to"> {
  const first = name.split(" ")[0] || "there";
  const logo = `${siteUrl}/images/logo-mark.png?v=3`;
  return {
    subject: "Reset your Wealthora Bet password",
    text: `Hi ${first},\n\nSomeone asked to reset the password for your Wealthora Bet account. To choose a new password, open this link (valid for ${minutes} minutes, one use only):\n\n${link}\n\nIf you didn't ask for this, ignore this email: your password stays the same. Never share this link with anyone, including Wealthora Bet staff.\n\nNeed help? ${support}\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.6">
  <div style="background:#000;padding:18px 24px;border-radius:8px 8px 0 0"><img src="${esc(logo)}" width="34" height="34" alt="" style="vertical-align:middle;border:0"> <span style="color:#fff;font-weight:800;letter-spacing:.12em;margin-left:8px;vertical-align:middle">WEALTHORA <span style="color:#ff9300">BET</span></span></div>
  <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;padding:24px">
    <p>Hi ${esc(first)},</p>
    <p>Someone asked to reset the password for your Wealthora Bet account. The link below is valid for <strong>${minutes} minutes</strong> and works once.</p>
    <p style="margin:26px 0"><a href="${esc(link)}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:12px 26px;display:inline-block">Choose a new password</a></p>
    <p style="font-size:13px;color:#4b5563">Or paste this into your browser:<br><span style="word-break:break-all">${esc(link)}</span></p>
    <p style="font-size:13px;color:#4b5563">If you didn't ask for this, ignore this email: your password stays the same. Never share this link with anyone, including Wealthora Bet staff.</p>
    <p style="font-size:13px;color:#6b7280">Need help? ${esc(support)}</p>
  </div></div>`,
  };
}

/** A plain account alert (bet settled, deposit credited, …). Sent only to members who switched email alerts on. */
export function alertEmail(name: string, title: string, body: string, siteUrl = "", opts: { path?: string; button?: string; why?: string } = {}): Omit<Mail, "to"> {
  const first = name.split(" ")[0] || "there";
  const logo = `${siteUrl}/images/logo-mark.png?v=3`;
  const link = `${siteUrl}${opts.path ?? "/dashboard/notifications"}`;
  const why = opts.why ?? "You get these because email alerts are switched on in your Settings.";
  const button = opts.button ?? "Open my account";
  return {
    subject: `${title} · Wealthora Bet`,
    text: `Hi ${first},\n\n${title}\n${body}\n\n${button}: ${link}\n\n${why} 18+ only. Please bet responsibly.\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937;line-height:1.6">
  <div style="background:#000;padding:18px 24px;border-radius:8px 8px 0 0"><img src="${esc(logo)}" width="34" height="34" alt="" style="vertical-align:middle;border:0"> <span style="color:#fff;font-weight:800;letter-spacing:.12em;margin-left:8px;vertical-align:middle">WEALTHORA <span style="color:#ff9300">BET</span></span></div>
  <div style="border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px;padding:24px">
    <p>Hi ${esc(first)},</p>
    <p style="font-size:17px;font-weight:700;margin-bottom:6px">${esc(title)}</p>
    <p style="margin-top:0">${esc(body)}</p>
    <p style="margin:24px 0"><a href="${esc(link)}" style="background:#ff9300;color:#fff;text-decoration:none;font-weight:700;border-radius:999px;padding:11px 24px;display:inline-block">${esc(button)}</a></p>
    <p style="font-size:12px;color:#6b7280">${esc(why)} 18+ only. Please bet responsibly.</p>
  </div></div>`,
  };
}
