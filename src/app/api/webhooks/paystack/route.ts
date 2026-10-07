import { validSignature } from "@/server/paystack";
import { settleCardPayment } from "@/server/payments";
import { finishPayout } from "@/server/payouts";

export const dynamic = "force-dynamic";

/**
 * Paystack webhook. Set this URL in your Paystack dashboard (Settings → API Keys & Webhooks):
 *   https://<your-site>/api/webhooks/paystack
 * Requests are accepted only with a valid HMAC-SHA512 signature. Duplicates are harmless (crediting is idempotent).
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"))) return new Response("invalid signature", { status: 401 });

  let event: { event?: string; data?: { reference?: string; reason?: string } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("bad request", { status: 400 });
  }

  if (event.event === "charge.success" && typeof event.data?.reference === "string") {
    try {
      await settleCardPayment(event.data.reference);
    } catch (e) {
      console.error("[paystack webhook] settle failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 }); // Paystack retries on non-2xx
    }
  }
  // Instant withdrawals: Paystack tells us how each transfer ended.
  if ((event.event === "transfer.success" || event.event === "transfer.failed" || event.event === "transfer.reversed") && typeof event.data?.reference === "string") {
    try {
      await finishPayout(event.data.reference, event.event, typeof event.data.reason === "string" ? event.data.reason.slice(0, 120) : undefined);
    } catch (e) {
      console.error("[paystack webhook] payout update failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 });
    }
  }
  return new Response("ok");
}
