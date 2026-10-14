import { billServices, billsEnabled } from "@/server/bills";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/bills/services: what can be bought (airtime, data, tv, power, education) by service id, and this account's limits. */
export async function GET(request: Request) {
  const g = await guard(request, "bills");
  if (!g.ok) return g.res;
  if (!billsEnabled()) return json({ error: "Bill payments are not available right now." }, 503);
  return json({ services: billServices(), limits: { perPayment: g.auth.account.billsMax / 100, perDay: g.auth.account.billsDaily / 100, currency: "NGN" } });
}
