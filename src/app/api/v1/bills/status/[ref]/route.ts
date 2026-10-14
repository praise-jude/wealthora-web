import { billById } from "@/server/bills";
import { guard, json, preflight } from "../../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** GET /api/v1/bills/status/{ref}: where a payment stands (pending, delivered, refunded), with any token or PIN. */
export async function GET(request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const g = await guard(request, "bills");
  if (!g.ok) return g.res;
  const ref = (await params).ref;
  if (!/^[A-Za-z0-9]{1,40}$/.test(ref)) return json({ error: "Unknown reference." }, 404);
  if (g.auth.test && ref.startsWith("test")) return json({ ref, status: "delivered", token: null, sandbox: true });
  const b = await billById(g.auth.userId, ref);
  if (!b) return json({ error: "Unknown reference." }, 404);
  return json({ ref: b.id, service: b.service, target: b.target, amount: b.amount / 100, status: b.status, token: b.token, note: b.note, createdAt: b.createdAt });
}
