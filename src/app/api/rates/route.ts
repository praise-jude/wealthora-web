import { getCurrentUser } from "@/server/auth";
import { getRates } from "@/server/rates";

export const dynamic = "force-dynamic";

/** Indicative crypto-to-naira rates for signed-in members and admins. */
export async function GET() {
  if (!(await getCurrentUser())) return Response.json({ error: "Sign in required" }, { status: 401 });
  const rates = await getRates();
  return Response.json({ rates }, { headers: { "Cache-Control": "private, max-age=20" } });
}
