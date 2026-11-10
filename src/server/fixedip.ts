/**
 * Korapay only sends payouts for requests from IP addresses whitelisted in its dashboard (Settings → Security → IP
 * Whitelisting). Vercel has no fixed outgoing address, so with FIXED_IP_PROXY_URL set (a static-IP proxy such as QuotaGuard
 * Static or Fixie: http://user:pass@host:port), Korapay calls go out through that proxy and always come from its fixed IPs.
 * Unset, nothing changes. Only Korapay calls use it; the rest of the site connects directly.
 */
import http from "node:http";
import https from "node:https";
import tls from "node:tls";

const proxyUrl = () => (process.env.FIXED_IP_PROXY_URL ?? "").trim();
export const viaFixedIp = () => Boolean(proxyUrl());

/** The request never reached the far end (proxy unreachable, refused, or slow to connect), so nothing was sent. */
export class FixedIpNotSent extends Error {}

type Req = { method: string; headers: Record<string, string>; body?: string; timeoutMs: number };

/** One HTTPS request tunnelled through the fixed-IP proxy (HTTP CONNECT). Resolves with the status and the raw body. */
export function fixedIpRequest(url: string, { method, headers, body, timeoutMs }: Req): Promise<{ status: number; text: string }> {
  const proxy = new URL(proxyUrl());
  const target = new URL(url);
  const port = Number(target.port || 443);
  return new Promise((resolve, reject) => {
    let done = false;
    let sent = false;
    const sockets: { destroy: () => void }[] = [];
    const finish = (err: Error | null, value?: { status: number; text: string }) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) {
        sockets.forEach((s) => s.destroy());
        reject(sent ? err : new FixedIpNotSent(`fixed-IP proxy: ${err.message}`));
      } else resolve(value!);
    };
    const timer = setTimeout(() => finish(new Error("no answer through the fixed-IP proxy")), timeoutMs);

    const auth = proxy.username
      ? { "Proxy-Authorization": "Basic " + Buffer.from(`${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`).toString("base64") }
      : {};
    const connect = http.request({
      host: proxy.hostname,
      port: Number(proxy.port || 80),
      method: "CONNECT",
      path: `${target.hostname}:${port}`,
      headers: { Host: `${target.hostname}:${port}`, ...auth },
    });
    sockets.push(connect);
    connect.on("error", (e) => finish(e));
    connect.on("connect", (res, socket) => {
      sockets.push(socket);
      if (res.statusCode !== 200) return finish(new Error(`the fixed-IP proxy refused the connection (${res.statusCode})`));
      const req = https.request(
        {
          host: target.hostname,
          port,
          path: target.pathname + target.search,
          method,
          headers: { ...headers, ...(body ? { "Content-Length": String(Buffer.byteLength(body)) } : {}) },
          createConnection: () => tls.connect({ socket, servername: target.hostname }),
        },
        (resp) => {
          const chunks: Buffer[] = [];
          resp.on("data", (c: Buffer) => chunks.push(c));
          resp.on("end", () => finish(null, { status: resp.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
          resp.on("error", (e) => finish(e));
        },
      );
      sockets.push(req);
      sent = true;
      req.on("error", (e) => finish(e));
      if (body) req.write(body);
      req.end();
    });
    connect.end();
  });
}
