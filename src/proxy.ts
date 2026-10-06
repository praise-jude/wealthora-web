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
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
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
  matcher: ["/", "/dashboard/:path*", "/admin/:path*", "/agent/:path*"],
};
