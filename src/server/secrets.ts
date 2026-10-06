/**
 * Small helpers for values that must not sit in the database in the clear.
 *
 * Set SECRETS_KEY (any long random string) in the server environment. With it:
 *  - two-step login secrets are stored encrypted (AES-256-GCM), and
 *  - ID numbers get a keyed fingerprint so the same ID can't be used on two accounts, without the number being stored.
 * Without it the site still works: two-step secrets are stored as they are and the duplicate-ID check is skipped.
 * Never change SECRETS_KEY once members have set up two-step login: their codes would stop working.
 *
 * Plain TypeScript (node:crypto only) so it runs inside Next.js and from Node scripts/tests.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

const key = (): Buffer | null => {
  const k = process.env.SECRETS_KEY;
  return k && k.length >= 16 ? createHash("sha256").update(k).digest() : null;
};
export const secretsKeySet = () => key() !== null;

/** Encrypt a short text for storage. "v1.<iv>.<tag>.<data>" with the key, "p.<text>" without one. */
export function seal(text: string): string {
  const k = key();
  if (!k) return `p.${text}`;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

/** Reverse of seal(). Null when it can't be read (wrong or missing key, or damaged). */
export function unseal(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  if (sealed.startsWith("p.")) return sealed.slice(2);
  const [v, iv, tag, data] = sealed.split(".");
  const k = key();
  if (v !== "v1" || !iv || !tag || !data || !k) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * A fingerprint of an ID number that is the same every time for the same ID, but can't be turned back into the number
 * without SECRETS_KEY. Null when no key is set (a plain hash of an 11-digit number could simply be guessed).
 */
export function idFingerprint(idType: string, idNumber: string): string | null {
  const k = key();
  if (!k) return null;
  return createHmac("sha256", k).update(`${idType.toLowerCase()}:${idNumber.replace(/\s/g, "").toUpperCase()}`).digest("hex");
}
