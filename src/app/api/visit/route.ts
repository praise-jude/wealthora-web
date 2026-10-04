import { getCurrentUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";
import { notifyVisit } from "@/server/telegram";

export const dynamic = "force-dynamic";

const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, max);

/** Called once per browser session by the page beacon. Always answers 204 so it can never slow or break a page. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { path?: string; referrer?: string };
    const hasSession = (request.headers.get("cookie") ?? "").includes("wh_session=");
    const user = hasSession ? await getCurrentUser().catch(() => null) : null;
    if (!(user && isAdminRole(user.role))) {
      let referrer = "";
      try {
        referrer = body.referrer ? new URL(String(body.referrer)).host : "";
      } catch {
        referrer = "";
      }
      const h = request.headers;
      let city = "";
      try {
        city = decodeURIComponent(h.get("x-vercel-ip-city") ?? "");
      } catch {
        city = "";
      }
      notifyVisit({
        path: clean(body.path, 120) || "/",
        referrer: clean(referrer, 80),
        ua: clean(h.get("user-agent"), 300),
        country: clean(h.get("x-vercel-ip-country"), 4),
        city: clean(city, 60),
      });
    }
  } catch {
    // never fail a page over a visitor ping
  }
  return new Response(null, { status: 204 });
}
