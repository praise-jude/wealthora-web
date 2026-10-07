import { auditOp } from "@/server/audit";
import { betLimits, getSettings } from "@/server/settings";
import { handleUssd } from "@/server/ussd";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Africa's Talking USSD callback. Set the callback URL in their dashboard to https://<your site>/api/ussd?key=<USSD_SECRET>.
 * Without USSD_SECRET this route is off. Replies are plain text starting "CON " or "END ".
 */
export async function POST(req: Request) {
  const secret = process.env.USSD_SECRET;
  if (!secret || new URL(req.url).searchParams.get("key") !== secret) return new Response("END Service unavailable", { status: 403, headers: { "Content-Type": "text/plain" } });
  const form = await req.formData().catch(() => null);
  const phone = String(form?.get("phoneNumber") ?? "");
  const text = String(form?.get("text") ?? "").slice(0, 200);
  const cfg = await getSettings();
  let reply: string;
  try {
    reply = await handleUssd(phone, text, {
      mode: cfg.realBetting ? "real" : "demo",
      limits: betLimits(cfg),
      siteName: site.name,
      audit: (userId) => (action, target) => auditOp({ actor: null, action: `USSD (${userId}): ${action}`, target }),
    });
  } catch (e) {
    console.error("[ussd]", e);
    reply = "END Something went wrong. Please try again.";
  }
  return new Response(reply, { headers: { "Content-Type": "text/plain" } });
}
