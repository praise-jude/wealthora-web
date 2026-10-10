import { getCurrentUser } from "@/server/auth";
import { isAdminRole } from "@/server/rbac";
import { notifyVisit } from "@/server/telegram";
import { recordInstall, recordVisit } from "@/server/traffic";

export const dynamic = "force-dynamic";

const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f<>]/g, "").slice(0, max);

/**
 * Called once per browser session by the page beacon (and once per device when the app is installed). Counts the visit for the
 * Admin Centre and alerts the owner. Admins are never counted. Always answers 204 so it can never slow or break a page.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { path?: string; referrer?: string; visitor?: string; app?: boolean; install?: string; download?: string };
    const hasSession = (request.headers.get("cookie") ?? "").includes("wh_session=");
    const user = hasSession ? await getCurrentUser().catch(() => null) : null;
    if (user && isAdminRole(user.role)) return new Response(null, { status: 204 });
    const h = request.headers;
    const ua = clean(h.get("user-agent"), 300);
    if (body.download === "apk") {
      await recordVisit({ visitor: body.visitor ?? `dl${Date.now().toString(36)}xxxxxx`, path: "/download/apk", referrer: "", country: clean(h.get("x-vercel-ip-country"), 4), city: "", ua, app: false, userId: user?.id ?? null }).catch(() => {});
      return new Response(null, { status: 204 });
    }
    if (body.install === "prompt" || body.install === "opened") {
      await recordInstall(body.visitor, ua, body.install, user?.id ?? null).catch(() => false);
      return new Response(null, { status: 204 });
    }
    let referrer = "";
    try {
      referrer = body.referrer ? new URL(String(body.referrer)).host : "";
    } catch {
      referrer = "";
    }
    let city = "";
    try {
      city = decodeURIComponent(h.get("x-vercel-ip-city") ?? "");
    } catch {
      city = "";
    }
    const v = { path: clean(body.path, 120) || "/", referrer: clean(referrer, 80), ua, country: clean(h.get("x-vercel-ip-country"), 4), city: clean(city, 60) };
    await recordVisit({ ...v, visitor: body.visitor, app: body.app === true, userId: user?.id ?? null }).catch(() => {});
    notifyVisit(v);
  } catch {
    // never fail a page over a visitor ping
  }
  return new Response(null, { status: 204 });
}
