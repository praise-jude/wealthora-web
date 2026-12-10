import "server-only";

/**
 * Text-message alerts through Termii (termii.com), a Nigerian SMS provider. Every message costs money, so SMS is off
 * until these are set in the server environment, and each member has to switch SMS alerts on for themselves:
 *   TERMII_API_KEY     from the Termii dashboard
 *   TERMII_SENDER_ID   your approved sender name (up to 11 characters), or your WhatsApp device ID for the whatsapp channel
 *   TERMII_BASE_URL    the base URL Termii shows on your dashboard (defaults to https://v3.api.termii.com)
 *   TERMII_CHANNEL     generic (default), dnd (delivers to do-not-disturb numbers) or whatsapp
 *   TERMII_WHATSAPP_ID your Termii WhatsApp device/sender ID: switches on WhatsApp alerts as a separate channel from SMS
 * Without an approved sender ID, texts still go out through Termii's Number API (from Termii's own numbers, no sender name):
 * used when TERMII_SENDER_ID is empty, and automatically whenever Termii refuses the sender ID (e.g. still awaiting approval).
 * Best-effort: a failed message never affects the action that caused it.
 */
export const smsConfigured = () => Boolean(process.env.TERMII_API_KEY);
/** Members' SMS alerts are offered only once the sender name is approved and set (owner's rule: only fully working services on). */
export const smsAlertsReady = () => smsConfigured() && Boolean(process.env.TERMII_SENDER_ID?.trim());
export const whatsappConfigured = () => Boolean(process.env.TERMII_API_KEY && process.env.TERMII_WHATSAPP_ID);

/** A WhatsApp alert through Termii's WhatsApp channel (needs TERMII_WHATSAPP_ID). */
export async function sendWhatsApp(phone: string, text: string): Promise<boolean> {
  if (!whatsappConfigured()) return false;
  return (await sendSmsDetailed(phone, text, { channel: "whatsapp", from: process.env.TERMII_WHATSAPP_ID! })).ok;
}

export async function sendSms(phone: string, text: string): Promise<boolean> {
  return (await sendSmsDetailed(phone, text)).ok;
}

/** Same as sendSms, but also returns what the provider said, for the test button in Admin → System Health. */
export async function sendSmsDetailed(phone: string, text: string, via?: { channel: string; from: string }, maxChars = 300): Promise<{ ok: boolean; detail: string }> {
  if (!via && !smsConfigured()) return { ok: false, detail: "SMS isn't set up: TERMII_API_KEY is missing." };
  const to = phone.replace(/[^0-9]/g, "");
  if (to.length < 8) return { ok: false, detail: "That phone number isn't valid." };
  if (!via && !process.env.TERMII_SENDER_ID?.trim()) return sendByNumber(to, text.slice(0, maxChars));
  const first = await sendWithSender(to, text, via, maxChars);
  // Sender ID not approved (or not registered) yet: send it from a Termii number instead, so the message still arrives.
  if (!first.ok && !via && /sender/i.test(first.detail)) {
    const second = await sendByNumber(to, text.slice(0, maxChars));
    if (second.ok) return { ok: true, detail: `Sent from a Termii number (sender ID not approved yet). ${second.detail}` };
    // Say what to do, in plain words: both fixes are on Termii's side.
    const hint = [
      /NOT_APPROVED|not registered/i.test(first.detail) ? `the sender ID "${process.env.TERMII_SENDER_ID}" isn't approved for this Termii account yet (Termii dashboard → Sender ID: request it or wait for approval, and check the spelling matches TERMII_SENDER_ID exactly)` : null,
      /\(404\)/.test(second.detail) ? "Termii's Number API (texts from Termii's own numbers) isn't switched on for this account; ask Termii support to enable it" : null,
    ].filter(Boolean);
    return { ok: false, detail: `${first.detail} · Number API: ${second.detail}${hint.length ? ` → To fix: ${hint.join("; and ")}.` : ""}` };
  }
  return first;
}

/** Termii's Number API: no sender ID needed (the text comes from one of Termii's numbers). */
async function sendByNumber(to: string, sms: string): Promise<{ ok: boolean; detail: string }> {
  const base = (process.env.TERMII_BASE_URL || "https://v3.api.termii.com").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/api/sms/number/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: process.env.TERMII_API_KEY, to, sms }),
      signal: AbortSignal.timeout(8_000),
    });
    const body = (await res.text().catch(() => "")).slice(0, 300);
    let said = body;
    try {
      const j = JSON.parse(body) as { message?: unknown };
      if (typeof j.message === "string") said = j.message;
    } catch {
      // not JSON
    }
    if (!res.ok) console.error("[sms] Termii Number API refused:", res.status, said);
    return { ok: res.ok, detail: res.ok ? said || "Accepted." : `Termii refused it (${res.status}): ${said || "no reason given"}` };
  } catch (e) {
    console.error("[sms] number send failed:", e instanceof Error ? e.message : e);
    return { ok: false, detail: "Couldn't reach Termii. Try again." };
  }
}

async function sendWithSender(to: string, text: string, via: { channel: string; from: string } | undefined, maxChars: number): Promise<{ ok: boolean; detail: string }> {
  const base = (process.env.TERMII_BASE_URL || "https://v3.api.termii.com").replace(/\/$/, "");
  const channel = via?.channel ?? (["generic", "dnd", "whatsapp"].includes(process.env.TERMII_CHANNEL ?? "") ? process.env.TERMII_CHANNEL : "generic");
  try {
    const res = await fetch(`${base}/api/sms/send`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ api_key: process.env.TERMII_API_KEY, to, from: via?.from ?? process.env.TERMII_SENDER_ID, sms: text.slice(0, maxChars), type: "plain", channel }),
      signal: AbortSignal.timeout(8_000),
    });
    const body = (await res.text().catch(() => "")).slice(0, 300);
    let said = body;
    try {
      const j = JSON.parse(body) as { message?: unknown };
      if (typeof j.message === "string") said = j.message;
    } catch {
      // not JSON: show the text as it came
    }
    if (!res.ok) console.error("[sms] provider refused the message:", res.status, said);
    return { ok: res.ok, detail: res.ok ? said || "Accepted." : `Termii refused it (${res.status}): ${said || "no reason given"}` };
  } catch (e) {
    console.error("[sms] send failed:", e instanceof Error ? e.message : e);
    return { ok: false, detail: "Couldn't reach Termii. Check the base URL and try again." };
  }
}
