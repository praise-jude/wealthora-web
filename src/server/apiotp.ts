import "server-only";
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { get, newId, nowIso, op, transact, update } from "./appwrite";
import { sendApiSms } from "./apimessaging";
import { normalizePhone } from "@/lib/phone";

/**
 * OTP verification API: an approved business sends a one-time code by SMS (paid as one SMS page from its wallet through the
 * Messaging API, refunded if not sent), then checks the code its customer typed. Only a hash of the code is kept; a code works
 * once, for its time limit, with at most 5 tries. Sandbox keys always get the code 123456 and nothing is sent or charged.
 */
type OtpRow = { user_id: string; to: string; code_hash: string; expires_at: string; attempts: number; status: string; created_at: string };
const hash = (id: string, code: string) => createHash("sha256").update(`otp:${id}:${code}`).digest("hex");
const MAX_TRIES = 5;

export async function sendOtp(userId: string, input: { to: string; brand?: string; length?: number; ttlMinutes?: number }, pricePerPage: number, dailyPages: number, test: boolean): Promise<{ ok: true; id: string; expiresAt: string; sandboxCode?: string } | { ok: false; status: number; error: string }> {
  const to = normalizePhone(String(input.to ?? ""));
  if (!to) return { ok: false, status: 400, error: 'Give "to" as a phone number with country code, e.g. 2348031234567.' };
  const len = Number.isInteger(input.length) && input.length! >= 4 && input.length! <= 8 ? input.length! : 6;
  const ttl = Number.isInteger(input.ttlMinutes) && input.ttlMinutes! >= 1 && input.ttlMinutes! <= 30 ? input.ttlMinutes! : 10;
  const brand = String(input.brand ?? "").replace(/[^\p{L}\p{N} &.'-]/gu, "").trim().slice(0, 30) || "your";
  const code = test ? "123456".slice(0, len).padEnd(len, "0") : Array.from({ length: len }, () => randomInt(10)).join("");
  const id = `otp${newId()}`;
  if (!test) {
    const text = `Your ${brand} verification code is ${code}. It expires in ${ttl} minutes. Never share it with anyone.`;
    const s = await sendApiSms(userId, to, text, pricePerPage, dailyPages);
    if (!s.ok) return { ok: false, status: s.status, error: s.error };
  }
  const expiresAt = new Date(Date.now() + ttl * 60_000).toISOString();
  await transact([op.create("api_otps", id, { user_id: userId, to, code_hash: hash(id, code), expires_at: expiresAt, attempts: 0, status: "sent", created_at: nowIso() })]);
  return { ok: true, id, expiresAt, ...(test ? { sandboxCode: code } : {}) };
}

export async function verifyOtp(userId: string, id: string, code: string): Promise<{ ok: true; valid: boolean; reason?: string } | { ok: false; status: number; error: string }> {
  if (!/^otp[A-Za-z0-9]{1,40}$/.test(id)) return { ok: false, status: 400, error: 'Give the "id" you got from /otp/send.' };
  const row = await get<OtpRow>("api_otps", id).catch(() => null);
  if (!row || row.user_id !== userId) return { ok: false, status: 404, error: "Unknown code id." };
  if (row.status === "verified") return { ok: true, valid: false, reason: "already used" };
  if (row.status !== "sent") return { ok: true, valid: false, reason: row.status };
  if (Date.parse(row.expires_at) < Date.now()) {
    await update("api_otps", id, { status: "expired" }).catch(() => {});
    return { ok: true, valid: false, reason: "expired" };
  }
  if (row.attempts >= MAX_TRIES) return { ok: true, valid: false, reason: "too many tries" };
  const given = Buffer.from(hash(id, String(code ?? "").trim())), want = Buffer.from(row.code_hash);
  const match = given.length === want.length && timingSafeEqual(given, want);
  await update("api_otps", id, match ? { status: "verified", attempts: row.attempts + 1 } : { attempts: row.attempts + 1, ...(row.attempts + 1 >= MAX_TRIES ? { status: "failed" } : {}) });
  return match ? { ok: true, valid: true } : { ok: true, valid: false, reason: row.attempts + 1 >= MAX_TRIES ? "too many tries" : "wrong code" };
}
