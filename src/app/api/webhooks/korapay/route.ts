import { validKorapay } from "@/server/gateways";
import { settleCardPayment } from "@/server/payments";
import { finishPayout } from "@/server/payouts";

export const dynamic = "force-dynamic";

/**
 * Korapay webhook. Its address is sent with every payment (notification_url), so nothing needs setting in the Korapay dashboard.
 * Signed with HMAC-SHA256 of `data`; crediting still asks Korapay directly, so a repeated event is harmless.
 */
export async function POST(request: Request) {
  let event: { event?: string; data?: { reference?: string } };
  try {
    event = await request.json();
  } catch {
    return new Response("bad request", { status: 400 });
  }
  if (!validKorapay(event.data, request.headers.get("x-korapay-signature"))) return new Response("invalid signature", { status: 401 });
  const ref = event.data?.reference;
  if (event.event === "charge.success" && typeof ref === "string" && /^WLP-[a-f0-9]{16}$/.test(ref)) {
    try {
      await settleCardPayment(ref);
    } catch (e) {
      console.error("[korapay webhook] settle failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 });
    }
  }
  // Payouts (withdrawals): Korapay tells us how each transfer ended. Its address is sent with every payout.
  if ((event.event === "transfer.success" || event.event === "transfer.failed") && typeof ref === "string" && ref.startsWith("WDR")) {
    try {
      const reason = (event.data as { message?: unknown } | undefined)?.message;
      await finishPayout(ref, event.event, typeof reason === "string" ? reason.slice(0, 120) : undefined, "korapay");
    } catch (e) {
      console.error("[korapay webhook] payout update failed:", e instanceof Error ? e.message : e);
      return new Response("temporary error", { status: 500 });
    }
  }
  return new Response("ok");
}
