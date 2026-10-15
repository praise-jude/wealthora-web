import { verifyOtp } from "@/server/apiotp";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** POST /api/v1/otp/verify {"id": "otp…", "code": "123456"} → {"valid": true} or {"valid": false, "reason": "wrong code" | "expired" | …}. Free. */
export async function POST(request: Request) {
  const g = await guard(request, "messaging");
  if (!g.ok) return g.res;
  const b = (await request.json().catch(() => ({}))) as { id?: unknown; code?: unknown };
  const r = await verifyOtp(g.auth.userId, String(b.id ?? ""), String(b.code ?? ""));
  if (!r.ok) return json({ error: r.error }, r.status);
  return json({ valid: r.valid, ...(r.reason ? { reason: r.reason } : {}) });
}
