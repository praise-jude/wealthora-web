/**
 * Two-step login: turning it on, checking a code, recovery codes, turning it off.
 * Server actions call these after checking who is asking. A member's codes are checked one at a time (a lock per member),
 * and each 30-second code or recovery code works once.
 *
 * Plain TypeScript with explicit .ts imports so it runs inside Next.js and from Node scripts/tests.
 */
import { get, update, withLock } from "./appwrite.ts";
import { seal, unseal } from "./secrets.ts";
import { hashRecovery, looksLikeRecovery, newRecoveryCodes, newSecret, otpauthUrl, verifyCode } from "./totp.ts";

type Row = { email: string; totp_secret: string | null; totp_on: boolean | null; totp_last: number | null; totp_codes: string | null };
const ISSUER = "Wealthora Bet";

const codesOf = (row: Row): string[] => {
  try {
    const v: unknown = JSON.parse(row.totp_codes ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export type TwoStepStatus = { on: boolean; recoveryLeft: number };
export async function twoStepStatus(userId: string): Promise<TwoStepStatus> {
  const u = await get<Row>("users", userId);
  return { on: Boolean(u?.totp_on), recoveryLeft: u?.totp_on ? codesOf(u).length : 0 };
}

/** Step 1 of turning it on: make a secret for the member to add to their authenticator app. Nothing is switched on yet. */
export async function beginEnrolment(userId: string): Promise<{ ok: true; secret: string; url: string } | { ok: false; error: string }> {
  return withLock(`totp:${userId}`, async () => {
    const u = await get<Row>("users", userId);
    if (!u) return { ok: false as const, error: "Account not found." };
    if (u.totp_on) return { ok: false as const, error: "Two-step login is already on." };
    const secret = newSecret();
    await update("users", userId, { totp_secret: seal(secret), totp_on: false, totp_last: null, totp_codes: null });
    return { ok: true as const, secret, url: otpauthUrl(secret, u.email, ISSUER) };
  });
}

/** Step 2: the member types a code from the app. If it is right, two-step login is on and their recovery codes come back (shown once). */
export async function confirmEnrolment(userId: string, code: string): Promise<{ ok: true; recoveryCodes: string[] } | { ok: false; error: string }> {
  return withLock(`totp:${userId}`, async () => {
    const u = await get<Row>("users", userId);
    if (!u) return { ok: false as const, error: "Account not found." };
    if (u.totp_on) return { ok: false as const, error: "Two-step login is already on." };
    const secret = unseal(u.totp_secret);
    if (!secret) return { ok: false as const, error: "Start again: press “Set up two-step login”." };
    const step = verifyCode(secret, code, null);
    if (step === null) return { ok: false as const, error: "That code isn't right. Check the time on your phone is set automatically, then enter the newest code." };
    const codes = newRecoveryCodes();
    await update("users", userId, { totp_on: true, totp_last: step, totp_codes: JSON.stringify(codes.hashed) });
    return { ok: true as const, recoveryCodes: codes.plain };
  });
}

/** Is this the member's current 6-digit code, or one of their unused recovery codes? A code that passes can't be used again. */
export async function checkSecondFactor(userId: string, code: string): Promise<boolean> {
  const text = String(code ?? "").trim();
  if (!text || text.length > 40) return false;
  return withLock(`totp:${userId}`, async () => {
    const u = await get<Row>("users", userId);
    if (!u?.totp_on) return false;
    const secret = unseal(u.totp_secret);
    if (!secret) return false;
    const step = verifyCode(secret, text, u.totp_last ?? null);
    if (step !== null) {
      await update("users", userId, { totp_last: step });
      return true;
    }
    if (!looksLikeRecovery(text)) return false;
    const stored = codesOf(u);
    const hash = hashRecovery(text);
    if (!stored.includes(hash)) return false;
    await update("users", userId, { totp_codes: JSON.stringify(stored.filter((h) => h !== hash)) });
    return true;
  });
}

/** Replace the recovery codes with a new set. The caller has already checked a code. */
export async function regenerateRecoveryCodes(userId: string): Promise<string[]> {
  const codes = newRecoveryCodes();
  await update("users", userId, { totp_codes: JSON.stringify(codes.hashed) });
  return codes.plain;
}

/** Turn two-step login off and forget the secret. The caller decides who may do this (the member with a code, or an admin with a reason). */
export async function clearTwoStep(userId: string): Promise<void> {
  await withLock(`totp:${userId}`, () => update("users", userId, { totp_on: false, totp_secret: null, totp_last: null, totp_codes: null }));
}
