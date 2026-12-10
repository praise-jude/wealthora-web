import "server-only";
import { after } from "next/server";
import { getMany } from "./appwrite";
import { alertEmail, mailConfigured, sendMail } from "./mail";
import { pushToUser } from "./push";
import { sendSms, sendWhatsApp, smsAlertsReady, whatsappConfigured } from "./sms";

type Note = { user_id?: unknown; title?: unknown; body?: unknown };
type Prefs = { email: string; name: string; phone: string | null; disabled: boolean | null; notify_email: boolean | null; notify_sms: boolean | null; notify_whatsapp?: boolean | null };

/**
 * Send each new notification to the channels its member chose, on top of the in-app list:
 *  - push: every browser the member switched push alerts on in,
 *  - email: when they ticked email alerts and outgoing email is set up,
 *  - SMS: when they ticked SMS alerts and the SMS provider is set up.
 * Nothing here can fail the action that wrote the notification.
 */
export async function deliver(rows: Note[]): Promise<void> {
  const notes = rows.filter((r): r is { user_id: string; title: string; body: string } => typeof r.user_id === "string" && typeof r.title === "string" && typeof r.body === "string").slice(0, 50);
  if (!notes.length) return;
  const users = await getMany<Prefs>("users", notes.map((n) => n.user_id));
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  await Promise.all(
    notes.map(async (n) => {
      const u = users.get(n.user_id);
      if (!u || u.disabled) return;
      const jobs: Promise<unknown>[] = [pushToUser(n.user_id, { title: n.title, body: n.body })];
      if (u.notify_email && mailConfigured()) jobs.push(sendMail({ to: u.email, ...alertEmail(u.name, n.title, n.body, site) }));
      if (u.notify_sms && u.phone && smsAlertsReady()) jobs.push(sendSms(u.phone, `Wealthora Bet: ${n.title}. ${n.body}`));
      if (u.notify_whatsapp && u.phone && whatsappConfigured()) jobs.push(sendWhatsApp(u.phone, `*Wealthora Bet*
${n.title}
${n.body}`));
      await Promise.allSettled(jobs);
    }),
  );
}

/** Run deliver() after the response has gone out, so alerts never slow a bet or a payment down (and still finish on serverless hosts). */
export function deliverLater(rows: Note[]): void {
  const run = () => deliver(rows).catch((e) => console.error("[notify] delivery failed:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}
