import { sendOtp } from "@/server/apiotp";
import { getSettings } from "@/server/settings";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * POST /api/v1/otp/send {"to": "2348031234567", "brand": "QuickPay", "length": 6, "ttlMinutes": 10}
 * Sends a one-time code by SMS (one SMS page from your wallet; refunded if it can't be sent). Answers {"id", "expiresAt"}.
 * Approved Messaging accounts only. Sandbox keys: nothing is sent or charged and the code is always 123456.
 */
export async function POST(request: Request) {
  const g = await guard(request, "messaging");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { to?: unknown; brand?: unknown; length?: unknown; ttlMinutes?: unknown };
  const cfg = await getSettings();
  const r = await sendOtp(g.auth.userId, { to: String(b.to ?? ""), brand: String(b.brand ?? ""), length: Number(b.length) || undefined, ttlMinutes: Number(b.ttlMinutes) || undefined }, cfg.apiSmsPrice, g.auth.account.smsDaily, g.auth.test);
  if (!r.ok) return json({ status: "failed", error: r.error }, r.status);
  return json({ status: "sent", id: r.id, expiresAt: r.expiresAt, ...(r.sandboxCode ? { sandbox: true, sandboxCode: r.sandboxCode } : {}) });
}
