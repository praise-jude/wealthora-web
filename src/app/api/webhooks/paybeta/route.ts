import { validWebhookSignature } from "@/server/paybeta";

export const dynamic = "force-dynamic";

/**
 * Paybeta webhook (money-out VTU/bills). Set this URL in your Paybeta console:
 *   https://<your-site>/api/webhooks/paybeta
 *
 * Paybeta signs each callback: the `Signature` header is HMAC-SHA256 of the transaction reference (data.reference), keyed
 * with our secret key. We verify that first and reject anything unsigned — we never trust the body. Paybeta sends
 * transaction.successful / transaction.pending / transaction.failed; we log the outcome here and can settle our own
 * paybeta_payments row against it (the purchase call and transactionStatus() remain the source of truth for crediting).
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

  // The wallet debit / delivery for a Paybeta purchase is decided by our own purchase call and transactionStatus()
  // re-check (see paybeta.ts); this callback is confirmation. Record it for the audit trail.
  console.log(`[paybeta webhook] ${event.eventType ?? "event"} ${event.type ?? ""} ref=${reference} status=${event.data?.status ?? ""} txn=${event.data?.transactionId ?? ""}`);
  return Response.json({ status: "success" });
}

export async function GET() {
  return Response.json({ status: "success" });
}
