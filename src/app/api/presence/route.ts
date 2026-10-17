import { getCurrentUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";
import { recordPresence } from "@/server/traffic";

export const dynamic = "force-dynamic";

const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, max);

/**
 * The "still here" heartbeat behind Admin → Online now: pages send it about once a minute while they're on screen, from the
 * website or the installed app. Admins aren't counted. Always answers 204 so it can never slow or break a page.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { visitor?: string; app?: boolean; path?: string };
    const hasSession = (request.headers.get("cookie") ?? "").includes("wh_session=");
    const user = hasSession ? await getCurrentUser().catch(() => null) : null;
    if (user && isAdminRole(user.role)) return new Response(null, { status: 204 });
    const h = request.headers;
    let city = "";
    try {
      city = decodeURIComponent(h.get("x-vercel-ip-city") ?? "");
    } catch {
      city = "";
    }
    await recordPresence({
      visitor: body.visitor, userId: user?.id ?? null, app: body.app === true, ua: clean(h.get("user-agent"), 300),
      path: clean(body.path, 120) || "/", country: clean(h.get("x-vercel-ip-country"), 4), city: clean(city, 60),
    }).catch(() => {});
  } catch {
    // never fail a page over a heartbeat
  }
  return new Response(null, { status: 204 });
}
