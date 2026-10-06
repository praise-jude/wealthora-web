/**
 * Web push alerts (the notifications a phone or computer shows even when the site is closed), without any third-party
 * service: the browser's own push service delivers them. Implements RFC 8291 (message encryption, aes128gcm) and
 * RFC 8292 (VAPID) with node:crypto. The site's push keys are created on first use and kept in the settings table.
 *
 * Plain TypeScript with explicit .ts imports so it runs inside Next.js and from Node scripts/tests.
 * Everything here is best-effort: a failed push never affects the action that caused it.
 */
import { createCipheriv, createECDH, createHash, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { create, get, isConflict, listAll, nowIso, Q, remove } from "./appwrite.ts";

const b64 = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
const unb64 = (s: string) => Buffer.from(s, "base64url");

export type VapidKeys = { publicKey: string; privateKey: string };
let cached: VapidKeys | null = null;

/** The site's push identity. Made once, then read from the settings table (ids vapid_public / vapid_private). */
export async function vapidKeys(): Promise<VapidKeys> {
  if (cached) return cached;
  const read = async (): Promise<VapidKeys | null> => {
    const [pub, priv] = await Promise.all([get<{ value: string }>("settings", "vapid_public"), get<{ value: string }>("settings", "vapid_private")]);
    return pub && priv ? { publicKey: pub.value, privateKey: priv.value } : null;
  };
  let keys = await read();
  if (!keys) {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    try {
      // The private half goes in first: if two servers race, the loser's insert fails and it reads the winner's pair.
      await create("settings", "vapid_private", { value: b64(ecdh.getPrivateKey()), updated_by: null, updated_at: nowIso() });
      await create("settings", "vapid_public", { value: b64(ecdh.getPublicKey()), updated_by: null, updated_at: nowIso() });
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
    for (let i = 0; i < 5 && !keys; i++) {
      keys = await read();
      if (!keys) await new Promise((r) => setTimeout(r, 200));
    }
    if (!keys) throw new Error("push keys are not ready yet");
  }
  cached = keys;
  return keys;
}

/** Encrypt a message for one browser (RFC 8291). Returns the request body. */
export function encryptPayload(p256dh: string, auth: string, payload: Buffer): Buffer {
  const uaPublic = unb64(p256dh);
  const authSecret = unb64(auth);
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const ikm = Buffer.from(hkdfSync("sha256", shared, authSecret, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const salt = randomBytes(16);
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // 0x02 marks the end of the last (only) record.
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

/** The Authorization header that proves to the push service who is sending (RFC 8292). */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string, nowMs: number = Date.now()): string {
  const pub = unb64(keys.publicKey);
  const key = createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: keys.privateKey, x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33, 65)) } });
  const head = b64(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64(Buffer.from(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: subject })));
  const sig = sign("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${head}.${claims}.${b64(sig)}, k=${keys.publicKey}`;
}

export type PushMessage = { title: string; body: string; url?: string };
type Sub = { user_id: string; endpoint: string; p256dh: string; auth: string };

export const subscriptionId = (endpoint: string) => "ps" + createHash("sha256").update(endpoint).digest("hex").slice(0, 30);

/** Only real browser push services, over https. Stops the server being pointed at an arbitrary address. */
export function validEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && /(^|\.)(googleapis\.com|mozilla\.com|windows\.com|apple\.com|push\.apple\.com)$/.test(u.hostname) && endpoint.length <= 1000;
  } catch {
    return false;
  }
}

/** Remember a browser for a member. The same browser subscribing again replaces its old row. */
export async function saveSubscription(userId: string, sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  if (!validEndpoint(sub.endpoint)) return false;
  if (unb64(sub.p256dh).length !== 65 || unb64(sub.auth).length < 16 || unb64(sub.auth).length > 32) return false;
  const id = subscriptionId(sub.endpoint);
  await remove("push_subscriptions", id);
  const mine = await listAll("push_subscriptions", [Q.equal("user_id", userId), Q.select([])]);
  // Keep a member's list small: the 10 most recent browsers.
  for (const old of mine.slice(0, Math.max(0, mine.length - 9))) await remove("push_subscriptions", old.$id);
  await create("push_subscriptions", id, { user_id: userId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth, created_at: nowIso() });
  return true;
}

export async function removeSubscription(userId: string, endpoint: string): Promise<void> {
  const row = await get<Sub>("push_subscriptions", subscriptionId(endpoint));
  if (row && row.user_id === userId) await remove("push_subscriptions", row.$id);
}

/** Send one alert to every browser a member subscribed. Returns how many were accepted. Dead subscriptions are removed. */
export async function pushToUser(userId: string, message: PushMessage): Promise<number> {
  const subs = await listAll<Sub>("push_subscriptions", [Q.equal("user_id", userId)]);
  if (!subs.length) return 0;
  const keys = await vapidKeys();
  const subject = `mailto:${process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@example.com"}`;
  const payload = Buffer.from(JSON.stringify({ title: message.title.slice(0, 120), body: message.body.slice(0, 400), url: message.url ?? "/dashboard/notifications" }));
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        const res = await fetch(s.endpoint, {
          method: "POST",
          headers: { Authorization: vapidAuthorization(s.endpoint, keys, subject), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal" },
          body: new Uint8Array(encryptPayload(s.p256dh, s.auth, payload)),
          signal: AbortSignal.timeout(8_000),
        });
        if (res.ok) sent += 1;
        else if (res.status === 404 || res.status === 410) await remove("push_subscriptions", s.$id);
      } catch {
        // offline push service or a timeout: try again with the next alert
      }
    }),
  );
  return sent;
}
