/**
 * Admin alerts on WhatsApp through Meta's WhatsApp Cloud API (the same business number as WhatsApp betting):
 * WHATSAPP_TOKEN + WHATSAPP_PHONE_ID. The numbers to alert are set in Admin → Settings ("Admin WhatsApp numbers").
 *
 * Meta's rule: a business may send free text only within 24 hours of the person last messaging the business number.
 * Outside that window only an approved template is delivered. So:
 *  - WHATSAPP_ALERT_TEMPLATE set (a Utility template whose body is one variable, {{1}}): every alert uses it and always arrives;
 *    WHATSAPP_ALERT_LANG is its language code (default "en").
 *  - not set: alerts go as plain text, which arrives while the admin has messaged the business number in the last 24 hours.
 * Never throws: an alert must not break the action that raised it.
 */
export const whatsappCloudConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);

/** "+234 805 377 4667", "08053774667" or "2348053774667" → "2348053774667"; null when it isn't a phone number. */
export function waNumber(raw: string): string | null {
  const d = raw.replace(/[^\d]/g, "");
  if (/^0[789][01]\d{8}$/.test(d)) return `234${d.slice(1)}`;
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}

export type WaResult = { ok: true } | { ok: false; error: string };

async function post(body: Record<string, unknown>): Promise<WaResult> {
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...body }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { ok: true };
    const j = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } };
    return { ok: false, error: `${j.error?.message ?? `HTTP ${res.status}`}${j.error?.code ? ` (code ${j.error.code})` : ""}`.slice(0, 300) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "no answer" };
  }
}

/** One admin alert to one number (template when WHATSAPP_ALERT_TEMPLATE is set, else plain text). */
export async function sendWhatsAppAlert(to: string, title: string, detail = ""): Promise<WaResult> {
  if (!whatsappCloudConfigured()) return { ok: false, error: "WHATSAPP_TOKEN and WHATSAPP_PHONE_ID are not set." };
  const num = waNumber(to);
  if (!num) return { ok: false, error: `${to} isn't a phone number.` };
  const template = process.env.WHATSAPP_ALERT_TEMPLATE?.trim();
  if (template) {
    // Template variables can't hold new lines or tabs, or more than 4 spaces in a row.
    const text = `${title}${detail ? ` · ${detail}` : ""}`.replace(/\s+/g, " ").slice(0, 1000);
    return post({ to: num, type: "template", template: { name: template, language: { code: process.env.WHATSAPP_ALERT_LANG?.trim() || "en" }, components: [{ type: "body", parameters: [{ type: "text", text }] }] } });
  }
  return post({ to: num, type: "text", text: { body: `*Wealthora Bet · ${title}*${detail ? `\n${detail}` : ""}`.slice(0, 4000) } });
}

/** The admin numbers from the setting (separated by commas). */
export function adminWhatsappNumbers(setting: string): string[] {
  return [...new Set(setting.split(/[,;]+/).map((x) => waNumber(x)).filter((x): x is string => Boolean(x)))].slice(0, 5);
}
