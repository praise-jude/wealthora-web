import "server-only";

/**
 * Text-message alerts through Termii (termii.com), a Nigerian SMS provider. Every message costs money, so SMS is off
 * until these are set in the server environment, and each member has to switch SMS alerts on for themselves:
 *   TERMII_API_KEY     from the Termii dashboard
 *   TERMII_SENDER_ID   your approved sender name (up to 11 characters), or your WhatsApp device ID for the whatsapp channel
 *   TERMII_BASE_URL    the base URL Termii shows on your dashboard (defaults to https://v3.api.termii.com)
 *   TERMII_CHANNEL     generic (default), dnd (delivers to do-not-disturb numbers) or whatsapp
 * Best-effort: a failed message never affects the action that caused it.
 */
export const smsConfigured = () => Boolean(process.env.TERMII_API_KEY && process.env.TERMII_SENDER_ID);

export async function sendSms(phone: string, text: string): Promise<boolean> {
  if (!smsConfigured()) return false;
  const to = phone.replace(/[^0-9]/g, "");
  if (to.length < 8) return false;
  const base = (process.env.TERMII_BASE_URL || "https://v3.api.termii.com").replace(/\/$/, "");
  const channel = ["generic", "dnd", "whatsapp"].includes(process.env.TERMII_CHANNEL ?? "") ? process.env.TERMII_CHANNEL : "generic";
  try {
    const res = await fetch(`${base}/api/sms/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: process.env.TERMII_API_KEY, to, from: process.env.TERMII_SENDER_ID, sms: text.slice(0, 300), type: "plain", channel }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) console.error("[sms] provider refused the message:", res.status);
    return res.ok;
  } catch (e) {
    console.error("[sms] send failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
