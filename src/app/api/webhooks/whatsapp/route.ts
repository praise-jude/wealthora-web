import { createHmac, timingSafeEqual } from "node:crypto";
import { site } from "@/lib/site";
import { auditOp } from "@/server/audit";
import { handleChat } from "@/server/chatbet";
import { betLimits, getSettings } from "@/server/settings";

export const dynamic = "force-dynamic";

/**
 * WhatsApp Cloud API webhook (Meta). Set up in the Meta developer dashboard:
 *   Callback URL: https://<your site>/api/webhooks/whatsapp   Verify token: the value of WHATSAPP_VERIFY_TOKEN
 * Env: WHATSAPP_TOKEN (permanent access token), WHATSAPP_PHONE_ID (the business phone number id), WHATSAPP_VERIFY_TOKEN,
 * WHATSAPP_APP_SECRET (to check Meta's signature). Without them this route is off.
 */
const ready = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_VERIFY_TOKEN && process.env.WHATSAPP_APP_SECRET);

/** Meta checks the webhook once with a GET. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  if (ready() && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

async function send(to: string, body: string) {
  await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: body.slice(0, 4000) } }),
    signal: AbortSignal.timeout(10_000),
  }).catch((e) => console.error("[whatsapp] send failed", e));
}

type Incoming = { entry?: { changes?: { value?: { messages?: { from?: string; type?: string; text?: { body?: string } }[] } }[] }[] };

export async function POST(req: Request) {
  if (!ready()) return new Response("Off", { status: 404 });
  const raw = await req.text();
  // Only Meta can call this: the body is signed with the app secret.
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const want = `sha256=${createHmac("sha256", process.env.WHATSAPP_APP_SECRET!).update(raw).digest("hex")}`;
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return new Response("Bad signature", { status: 401 });
  let data: Incoming;
  try {
    data = JSON.parse(raw) as Incoming;
  } catch {
    return new Response("OK");
  }
  const cfg = await getSettings();
  for (const entry of data.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        if (!m.from) continue;
        const text = m.type === "text" ? (m.text?.body ?? "").slice(0, 200) : "";
        try {
          const reply = await handleChat(m.from, text, {
            real: cfg.realBetting, limits: betLimits(cfg), siteName: site.name, siteUrl: site.url,
            audit: (userId) => (action, target) => auditOp({ actor: null, action: `WhatsApp (${userId}): ${action}`, target }),
          });
          await send(m.from, reply);
        } catch (e) {
          console.error("[whatsapp]", e);
          await send(m.from, "Something went wrong. Please try again.");
        }
      }
    }
  }
  return new Response("OK");
}
