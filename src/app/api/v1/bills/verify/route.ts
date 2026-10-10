import { verifyCustomer } from "@/server/bills";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** POST /api/v1/bills/verify {service, number, type?}: check a meter, smartcard or JAMB profile and get the customer name. */
export async function POST(request: Request) {
  const g = await guard(request, "bills");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { service?: string; number?: string; type?: string };
  const r = await verifyCustomer(String(b.service ?? ""), String(b.number ?? "").replace(/\s+/g, ""), String(b.type ?? ""));
  return r.ok ? json({ name: r.name }) : json({ error: r.error }, 400);
}
