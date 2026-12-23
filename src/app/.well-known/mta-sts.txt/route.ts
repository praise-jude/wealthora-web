/**
 * MTA-STS policy (RFC 8461): tells other mail servers to deliver mail for wealthorabet.com only over verified TLS, and only to
 * Zoho's mail servers. Served at https://mta-sts.wealthorabet.com/.well-known/mta-sts.txt (that host points at this app through
 * the tunnel). The matching DNS TXT records are `_mta-sts` (v=STSv1; id=...) and `_smtp._tls` (TLS reports). If the mail
 * provider or its servers ever change, update the mx lines AND the `id` in the `_mta-sts` TXT record, or senders may hold mail.
 * mode: enforce. Raise max_age (seconds) once it has run cleanly, e.g. 604800 (1 week), then 2592000 (30 days).
 */
export const dynamic = "force-static";

const POLICY = ["version: STSv1", "mode: enforce", "mx: mx.zoho.com", "mx: mx2.zoho.com", "mx: mx3.zoho.com", "max_age: 86400", ""].join("\r\n");

export function GET() {
  return new Response(POLICY, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
