/** Liveness probe for load balancers / uptime monitors / Docker HEALTHCHECK. Public status only (no data), so any website may read it from the browser. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok", uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } },
  );
}
