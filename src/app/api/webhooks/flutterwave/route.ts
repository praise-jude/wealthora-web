import { validFlutterwave } from "@/server/gateways";
import { settleCardPayment } from "@/server/payments";

export const dynamic = "force-dynamic";

/**
 * Flutterwave webhook. In the Flutterwave dashboard (Settings → Webhooks) set the URL to https://<your-site>/api/webhooks/flutterwave
 * and a "Secret hash", and put the same value in FLW_SECRET_HASH. The event only tells us which payment to check: crediting asks
 * Flutterwave directly, so a forged or repeated event can never add money.
 */
export async function POST(request: Request) {
  if (!validFlutterwave(request.headers.get("verif-hash"))) return new Response("invalid signature", { status: 401 });
  let event: { event?: string; data?: { tx_ref?: string } };
  try {
    event = await request.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  const ref = event.data?.tx_ref;
  if (event.event === "charge.completed" && typeof ref === "string" && /^WLP-[a-f0-9]{16}$/.test(ref)) {
    try {
      await settleCardPayment(ref);
    } catch (e) {
      console.error("[flutterwave webhook] settle failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 }); // Flutterwave retries
    }
  }
  return new Response("ok");
}
