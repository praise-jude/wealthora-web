import { refreshBill } from "@/server/bills";
import { validWebhookSignature } from "@/server/paybeta";

export const dynamic = "force-dynamic";

/**
 * Paybeta webhook (money-out VTU/bills). Set this URL in your Paybeta console:
 *   https://<your-site>/api/webhooks/paybeta
 *
 * Paybeta signs each callback: the `Signature` header is HMAC-SHA256 of the transaction reference (data.reference), keyed
 * with our secret key. We verify that first and reject anything unsigned. Even a signed body is only a nudge: the payment is
 * finished (delivered, or refunded to the member) from Paybeta's own transaction query (refreshBill), never from the body.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  let event: { eventType?: string; type?: string; data?: { reference?: string; status?: string; amount?: string; transactionId?: string } };
  try {
    event = JSON.parse(raw) as typeof event;
  } catch {
    return new Response("bad request", { status: 400 });
  }

  const reference = event.data?.reference;
  if (typeof reference !== "string" || !reference) return new Response("no reference", { status: 400 });

  // Authenticity before anything else: recompute HMAC-SHA256(reference) and compare in constant time.
  if (!validWebhookSignature(reference, request.headers.get("Signature"))) return new Response("invalid signature", { status: 401 });

  const done = await refreshBill(reference.slice(0, 64)).catch(() => false);
  console.log(`[paybeta webhook] ${event.eventType ?? "event"} ${event.type ?? ""} ref=${reference} status=${event.data?.status ?? ""} finished=${done}`);
  return Response.json({ status: "success" });
}

export async function GET() {
  return Response.json({ status: "success" });
}
