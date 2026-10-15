import { lookupNetwork, NETWORK_SERVICE } from "@/lib/networks";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

const view = (raw: string) => {
  const l = lookupNetwork(raw);
  return { ...l, billsService: l.network ? NETWORK_SERVICE[l.network] : null };
};

/** GET /api/v1/lookup/network?phone=08031234567 → network (MTN, Glo, Airtel, 9mobile) from the NCC prefix, local and +234 forms. */
export async function GET(request: Request) {
  const g = await guard(request, "lookup");
  if (!g.ok) return g.res;
  const phone = new URL(request.url).searchParams.get("phone") ?? "";
  if (!phone) return json({ error: "Give ?phone=08031234567." }, 400);
  return json(view(phone));
}

/** POST /api/v1/lookup/network {"phones": ["0803…", "0805…"]} → up to 100 at once (one call). */
export async function POST(request: Request) {
  const g = await guard(request, "lookup");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { phones?: unknown };
  if (!Array.isArray(b.phones) || !b.phones.length || b.phones.length > 100) return json({ error: 'Give "phones": 1 to 100 numbers.' }, 400);
  return json({ results: b.phones.map((p) => view(String(p))) });
}
