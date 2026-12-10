import { NextResponse, type NextRequest } from "next/server";

/** The agents' own address, e.g. agents.wealthorabet.com. Any host starting with "agents." counts, or set AGENT_HOST exactly. */
function isAgentHost(request: NextRequest): boolean {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase().split(":")[0] ?? "";
  const exact = (process.env.AGENT_HOST ?? "").toLowerCase();
  return exact ? host === exact : host.startsWith("agents.");
}

/**
 * Fast, optimistic gate: no session cookie → straight to sign-in.
 * The real check (valid, unexpired session + role) happens server-side in the layouts via requireUser/requireAdmin/requireAgent.
 * On the agents' address the front page is the Agent area, not the public home page.
 */
/**
 * One address for search engines: http:// and the bare wealthorabet.com go to https://www.wealthorabet.com with a permanent
 * (308) redirect. Only page visits (GET/HEAD): payment webhooks and other POSTs are never redirected. Requests from the server
 * itself (127.0.0.1, no Cloudflare headers) are left alone.
 */
function canonicalRedirect(request: NextRequest): NextResponse | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase().split(":")[0] ?? "";
  let scheme = (request.headers.get("x-forwarded-proto") ?? "").split(",")[0]?.trim().toLowerCase() ?? "";
  try {
    scheme = (JSON.parse(request.headers.get("cf-visitor") ?? "{}") as { scheme?: string }).scheme ?? scheme;
  } catch {
    // keep x-forwarded-proto
  }
  const apex = host === "wealthorabet.com";
  if (!apex && !(scheme === "http" && host.endsWith("wealthorabet.com"))) return null;
  const { pathname, search } = request.nextUrl;
  return NextResponse.redirect(`https://${apex ? "www.wealthorabet.com" : host}${pathname}${search}`, 308);
}

export function proxy(request: NextRequest) {
  const moved = canonicalRedirect(request);
  if (moved) return moved;
  const { pathname, search } = request.nextUrl;
  const gated = ["/dashboard", "/admin", "/agent"].some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (pathname !== "/" && !gated) return NextResponse.next();
  if (pathname === "/") {
    if (!isAgentHost(request)) return NextResponse.next();
    return NextResponse.redirect(new URL(request.cookies.has("wh_session") ? "/agent" : "/sign-in?next=%2Fagent", request.url));
  }
  if (!request.cookies.has("wh_session")) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Every page (for the https://www. redirect); not the API, Next.js files or files with an extension (robots.txt, images…).
  matcher: ["/((?!api/|_next/|.*\\.[a-zA-Z0-9]+$).*)"],
};
