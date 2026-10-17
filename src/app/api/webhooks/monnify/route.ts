import { validMonnify } from "@/server/gateways";
import { settleCardPayment } from "@/server/payments";

export const dynamic = "force-dynamic";

/**
 * Monnify webhook. In the Monnify dashboard (Developer → Webhook URLs) set the transaction completion URL to
 * https://<your-site>/api/webhooks/monnify. Signed with HMAC-SHA512 of the raw body (monnify-signature); crediting still asks
 * Monnify directly, so a repeated event is harmless.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validMonnify(raw, request.headers.get("monnify-signature"))) return new Response("invalid signature", { status: 401 });
  let event: { eventType?: string; eventData?: { paymentReference?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const ref = event.eventData?.paymentReference;
  if (event.eventType === "SUCCESSFUL_TRANSACTION" && typeof ref === "string" && /^WLP-[a-f0-9]{16}$/.test(ref)) {
    try {
      await settleCardPayment(ref);
    } catch (e) {
      console.error("[monnify webhook] settle failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 });
    }
  }
  return new Response("ok");
}
