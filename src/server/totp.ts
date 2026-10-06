/**
 * Time-based one-time codes for two-step login (RFC 6238: HMAC-SHA1, 30-second steps, 6 digits), the kind every
 * authenticator app produces (Google Authenticator, Microsoft Authenticator, Authy, 1Password, …).
 * Plain TypeScript (node:crypto only) so it runs inside Next.js and from Node scripts/tests.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP = 30;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new 160-bit secret, in the base32 form authenticator apps expect. */
export const newSecret = () => base32Encode(randomBytes(20));

export const counterAt = (timeMs: number = Date.now()) => Math.floor(timeMs / 1000 / STEP);

/** The 6-digit code for one 30-second step. */
export function codeFor(secret: string, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1]! & 15;
  const n = ((h[o]! & 127) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, "0");
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Check a code. Accepts the current step and one either side (clocks drift). Returns the step that matched, or null.
 * Pass the last step this member used: a code at or before it is refused, so a code can't be used twice.
 */
export function verifyCode(secret: string, code: string, lastCounter: number | null, timeMs: number = Date.now()): number | null {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const now = counterAt(timeMs);
  let match: number | null = null;
  for (const c of [now - 1, now, now + 1]) if (same(codeFor(secret, c), clean) && (lastCounter === null || c > lastCounter)) match = match ?? c;
  return match;
}

/** The link a QR code carries so an authenticator app can add the account. */
export function otpauthUrl(secret: string, account: string, issuer: string): string {
  return `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;
}

// ---------- Recovery codes ----------
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");
/** Stored form of a recovery code. The codes are 60 random bits, so a plain hash can't be guessed back. */
export const hashRecovery = (code: string) => createHash("sha256").update(`wl-recovery:${normalise(code)}`).digest("hex").slice(0, 32);
export const looksLikeRecovery = (code: string) => normalise(code).length === 12;

/** Fresh one-time recovery codes ("ABCD-EFGH-JKLM"): the plain ones to show the member once, and their hashes to store. */
export function newRecoveryCodes(n = 8): { plain: string[]; hashed: string[] } {
  const plain = Array.from({ length: n }, () => {
    const raw = Array.from(randomBytes(12), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  });
  return { plain, hashed: plain.map(hashRecovery) };
}
