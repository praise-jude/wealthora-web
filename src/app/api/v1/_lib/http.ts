import { authenticate } from "@/server/apiplatform";
import { gameOff } from "@/server/gamecontrols";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "X-API-Key, Content-Type" };

/** JSON answer for the public developer API, readable from any website (CORS) and never cached by shared caches. */
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { ...CORS, "Cache-Control": "private, no-store" } });
export const preflight = () => new Response(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });

/** Check the X-API-Key header for a scope; returns the caller or a ready error response. */
export async function guard(request: Request, scope: "tips" | "bills" | "any") {
  // Switched off in Admin → Games → Game controls → Platform: every call is refused (nothing is counted or charged).
  if (await gameOff("api").catch(() => false)) return { ok: false as const, res: json({ error: "The API is paused for maintenance. Please try again later." }, 503) };
  const a = await authenticate(request.headers.get("x-api-key"), scope);
  return a.ok ? { ok: true as const, auth: a } : { ok: false as const, res: json({ error: a.error }, a.status) };
}
