import { refreshBill } from "@/server/bills";

export const dynamic = "force-dynamic";

/**
 * VTpass webhook. Set this URL in the VTpass dashboard (Settings → Callback URL / Webhook):
 *   https://www.wealthorabet.com/api/webhooks/vtpass
 * VTpass doesn't sign its callbacks, so nothing in the body is trusted: only the request id is read, and the payment's real status
 * is fetched from VTpass (refreshBill). VTpass retries until it gets {"response":"success"}, so that is always the reply.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { type?: string; data?: { requestId?: string; request_id?: string; content?: { transactions?: { requestId?: string } } } };
    const id = body?.data?.requestId ?? body?.data?.request_id ?? body?.data?.content?.transactions?.requestId;
    if (body?.type === "transaction-update" && typeof id === "string") await refreshBill(id.slice(0, 64));
  } catch (e) {
    console.error("[vtpass webhook]", e instanceof Error ? e.message : e);
  }
  return Response.json({ response: "success" });
}

export async function GET() {
  return Response.json({ response: "success" });
}
