import { NextResponse, type NextRequest } from "next/server";
import { tableName } from "@/server/appwrite";
import { sql } from "@/server/sql";

/**
 * A match page whose match isn't in our data answers 410 Gone here, before the page starts streaming. Inside the page,
 * notFound() comes too late to change the status (public pages stream behind a loading screen), so Google saw "200 + noindex"
 * soft 404s for the match pages lost in the move to the VPS. 410 tells Google to drop them. If the database can't be read the
 * request goes through as normal.
 */
async function missingMatch(pathname: string): Promise<Response | null> {
  const id = /^\/matches\/([A-Za-z0-9_]{1,40})(?:-|\/?$)/.exec(pathname)?.[1];
  if (!id) return null;
  try {
    const r = await sql<{ sport: string; league: string }>(`SELECT sport, league FROM ${tableName("fixtures")} WHERE id = $1`, [id]);
    const f = r.rows[0];
    if (f && f.sport.toLowerCase() === "football" && !f.league.startsWith("Demo ") && f.league !== "Engine Check") return null;
  } catch {
    return null;
  }
  const html = `<!doctype html><html lang="en-NG"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Match no longer available · Wealthora Bet</title>
<style>body{margin:0;font-family:system-ui,sans-serif;background:#0a0a0f;color:#fff;display:grid;place-items:center;min-height:100vh;padding:16px;text-align:center}a{color:#ff9300;font-weight:700}</style></head>
<body><main><h1>This match page is no longer available</h1><p>See today's games and live scores on <a href="/matches">Matches</a>, or past scores on <a href="/results">Results</a>.</p></main></body></html>`;
  return new Response(html, { status: 410, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex", "Cache-Control": "public, max-age=3600" } });
}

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
  const { pathname, search } = request.nextUrl;
  // The API only gets the http->https redirect (GET/HEAD): no apex->www hop for API clients.
  const apex = host === "wealthorabet.com" && !pathname.startsWith("/api/");
  if (!apex && !(scheme === "http" && host.endsWith("wealthorabet.com"))) return null;
  return NextResponse.redirect(`https://${apex ? "www.wealthorabet.com" : host}${pathname}${search}`, 308);
}

export async function proxy(request: NextRequest) {
  const moved = canonicalRedirect(request);
  if (moved) return moved;
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/")) return NextResponse.next();
  // Old public /football links: a real redirect here (a redirect inside the page arrives after it has started streaming).
  // Visitors and search engines go to the public Matches page, members to the football hub in the dashboard.
  if (pathname === "/football" || pathname.startsWith("/football/")) {
    return request.cookies.has("wh_session")
      ? NextResponse.redirect(new URL(`/dashboard${pathname}${search}`, request.url))
      : NextResponse.redirect(new URL("/matches", request.url), 308);
  }
  if (pathname.startsWith("/matches/") && (request.method === "GET" || request.method === "HEAD")) {
    const gone = await missingMatch(pathname);
    if (gone) return gone;
  }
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
  // Every page (for the https://www. redirect); and the API (http->https only); not Next.js files or files with an extension (robots.txt, images…).
  matcher: ["/((?!_next/|.*\\.[a-zA-Z0-9]+$).*)"],
};
