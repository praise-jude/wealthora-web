import { sendApiSms } from "@/server/apimessaging";
import { getSettings } from "@/server/settings";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * POST /api/v1/messaging/sms  {"to": "2348031234567", "message": "Your order is on its way"}
 * Sends one SMS (up to 480 characters = 3 pages), paid per page from your wallet. If it can't be sent you are refunded at once.
 * Approved businesses only; transactional messages (alerts, codes, receipts). No marketing to people who didn't opt in.
 */
export async function POST(request: Request) {
  const g = await guard(request, "messaging");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { to?: unknown; message?: unknown };
  if (g.auth.test) {
    const text = String(b.message ?? "");
    if (!String(b.to ?? "").trim() || !text.trim()) return json({ status: "failed", error: "Give \"to\" and \"message\"." }, 400);
    return json({ status: "sent", id: `test${Date.now().toString(36)}`, pages: Math.max(1, Math.ceil(text.length / 160)), cost: 0, currency: "NGN", sandbox: true, note: "Sandbox: no SMS was sent and nothing was charged." });
  }
  const cfg = await getSettings();
  const r = await sendApiSms(g.auth.userId, String(b.to ?? ""), String(b.message ?? ""), cfg.apiSmsPrice, g.auth.account.smsDaily);
  if (!r.ok) return json({ status: "failed", error: r.error }, r.status);
  return json({ status: "sent", id: r.id, pages: r.pages, cost: r.cost / 100, currency: "NGN" });
}
