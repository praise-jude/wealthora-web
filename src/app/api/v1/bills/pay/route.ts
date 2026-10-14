import { payBill } from "@/server/bills";
import { getSettings } from "@/server/settings";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * POST /api/v1/bills/pay {service, target, amount (NGN), variation?, type?, phone?}: pays from the business wallet. A failed payment
 * is refunded at once. Answers with the payment reference, checkable later at /api/v1/bills/status/{ref}.
 */
export async function POST(request: Request) {
  const g = await guard(request, "bills");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { service?: string; target?: string; amount?: number; variation?: string; type?: string; phone?: string };
  if (!/^[a-z-]{2,30}$/.test(String(b.service ?? ""))) return json({ error: "Give a service id (see /api/v1/bills/services)." }, 400);
  if (g.auth.test) return json({ status: "delivered", ref: `test${Date.now().toString(36)}`, token: null, message: "Sandbox: nothing was charged or sent. Use a live key for real payments.", sandbox: true });
  const cfg = await getSettings();
  const r = await payBill(
    g.auth.userId,
    { service: String(b.service), target: String(b.target ?? ""), amount: Math.round(Number(b.amount ?? 0) * 100), variation: b.variation ?? null, meterType: b.type, phone: b.phone ?? null },
    cfg.billsTurnoverPct,
    { max: g.auth.account.billsMax, daily: g.auth.account.billsDaily, discountPct: cfg.resellerDiscountPct },
  );
  if (!r.ok) return json({ status: "failed", error: r.error, ref: r.ref ?? null }, 400);
  return json({ status: r.status, ref: r.ref, token: r.token ?? null, message: r.message });
}
