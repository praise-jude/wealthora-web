import { NextResponse, type NextRequest } from "next/server";

/**
 * Fast, optimistic gate: no session cookie → straight to sign-in.
 * The real check (valid, unexpired session + role) happens server-side in the layouts via requireUser/requireAdmin.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("wh_session")) {
    const url = new URL("/sign-in", request.url);
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/admin/:path*", "/agent/:path*"],
};
