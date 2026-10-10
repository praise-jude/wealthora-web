import { variations } from "@/server/bills";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/bills/variations?service=mtn-data: bundles, TV packages or PIN types with their prices (NGN). */
export async function GET(request: Request) {
  const g = await guard(request, "bills");
  if (!g.ok) return g.res;
  const service = new URL(request.url).searchParams.get("service") ?? "";
  if (!/^[a-z-]{2,30}$/.test(service)) return json({ error: "Give ?service=<service id>." }, 400);
  return json({ service, variations: (await variations(service)).map((v) => ({ code: v.code, name: v.name, amount: v.amount / 100, fixed: v.fixed })) });
}
