/** Liveness probe for load balancers / uptime monitors / Docker HEALTHCHECK. */
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    { status: "ok", uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
