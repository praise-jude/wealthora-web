import { createHmac } from "node:crypto";

/**
 * Automatic identity checks against Nigerian records. Korapay Identity comes first (KORAPAY_SECRET_KEY, the same key as deposits;
 * Identity must be switched on for the account in Korapay's dashboard, and each lookup is paid from the Korapay balance): NIN and
 * BVN lookups at /identities/ng/nin|bvn. Until Korapay switches it on, its answer is "unavailable" and the next source (or a KYC
 * admin) takes over. Then Dojah (dojah.io): NIN and BVN lookups. Switched on by
 * DOJAH_APP_ID and DOJAH_SECRET_KEY; DOJAH_BASE_URL can point at Dojah's sandbox (https://sandbox.dojah.io) or a mock.
 * Smile ID (usesmileid.com) is the second source, used when Dojah isn't set up or can't answer. Switched on by SMILE_PARTNER_ID
 * and SMILE_API_KEY; SMILE_BASE_URL can point at its sandbox (https://testapi.smileidentity.com/v1).
 *
 * The full ID number is sent to the checking service for the lookup only and is never stored here. A submission is approved
 * automatically only when BOTH the name and the date of birth match the record; anything else goes to a KYC admin with the reason.
 */
const BASE = () => (process.env.DOJAH_BASE_URL || "https://api.dojah.io").replace(/\/$/, "");
const dojahEnabled = () => Boolean(process.env.DOJAH_APP_ID && process.env.DOJAH_SECRET_KEY);
const smileEnabled = () => Boolean(process.env.SMILE_PARTNER_ID && process.env.SMILE_API_KEY);
const koraKey = () => (process.env.KORAPAY_SECRET_KEY ?? "").trim();
const korapayIdEnabled = () => Boolean(koraKey()) && process.env.KORAPAY_IDENTITY !== "off";
/** Prembly (prembly.com): PREMBLY_API_KEY (live_sk_… or test_sk_…), one header, same host for live and sandbox. Backup after Korapay. */
const premblyKey = () => (process.env.PREMBLY_API_KEY ?? "").trim();
const premblyEnabled = () => Boolean(premblyKey());
export const idCheckEnabled = () => korapayIdEnabled() || premblyEnabled() || dojahEnabled() || smileEnabled();
/** Checked automatically: Nigeria NIN / BVN (Korapay, Dojah, then Smile ID), Ghana Card and Kenyan National ID (Smile ID). */
export const AUTO_ID_TYPES = ["NIN", "BVN", "Ghana Card", "National ID"];
/** Smile ID country and id_type for each ID we check. */
const SMILE_ID: Record<string, [string, string]> = { NIN: ["NG", "NIN_V2"], BVN: ["NG", "BVN"], "Ghana Card": ["GH", "GHANA_CARD"], "National ID": ["KE", "NATIONAL_ID"] };

export type IdCheck = { result: "match" | "mismatch" | "not_found" | "unavailable"; detail: string };

type Entity = { first_name?: string; last_name?: string; middle_name?: string; firstname?: string; lastname?: string; middlename?: string; surname?: string; date_of_birth?: string; dob?: string; birthdate?: string };

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** Records come back as 1990-01-31, 31-01-1990, 31/01/1990 or 31-Jan-1990. Returns YYYY-MM-DD, or null. */
export function normaliseDob(raw: string | undefined): string | null {
  const t = (raw ?? "").trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2]!.padStart(2, "0")}-${m[3]!.padStart(2, "0")}`;
  m = /^(\d{1,2})[-/ ](\d{1,2})[-/ ](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})$/.exec(t);
  if (m && MONTHS[m[2]!.toLowerCase()]) return `${m[3]}-${MONTHS[m[2]!.toLowerCase()]}-${m[1]!.padStart(2, "0")}`;
  return null;
}

const tokens = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z]+/).filter((w) => w.length > 1);

/**
 * Does the name on the account match the record? Every word of the account name must be one of the record's names, and there
 * must be at least two (first and last), in any order. "Ada Okafor" matches a record "OKAFOR Adaeze"? No: "ada" isn't "adaeze".
 */
export function namesMatch(accountName: string, record: Entity): boolean {
  const mine = tokens(accountName);
  const theirs = new Set(tokens([record.first_name ?? record.firstname, record.middle_name ?? record.middlename, record.last_name ?? record.lastname ?? record.surname].filter(Boolean).join(" ")));
  return mine.length >= 2 && theirs.size >= 2 && mine.every((w) => theirs.has(w));
}

/** Look the ID up (Dojah first, then Smile ID) and compare it with the member's name and date of birth. Never throws. */
export async function checkIdentity(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  if (!idCheckEnabled() || !AUTO_ID_TYPES.includes(idType)) return { result: "unavailable", detail: "No automatic check for this ID type." };
  if ((idType === "NIN" || idType === "BVN") && !/^\d{11}$/.test(idNumber)) return { result: "not_found", detail: `${idType} numbers have 11 digits.` };
  const ng = idType === "NIN" || idType === "BVN";
  // Korapay and Dojah are used for Nigerian IDs only; Ghana and Kenya go to Smile ID.
  const kora = korapayIdEnabled() && ng ? await korapayCheck(idType, idNumber, accountName, dob) : null;
  if (kora && kora.result !== "unavailable") return kora;
  const prem = premblyEnabled() && ng ? await premblyCheck(idType, idNumber, accountName, dob) : null;
  if (prem && prem.result !== "unavailable") return prem;
  const dojah = dojahEnabled() && ng ? await dojahCheck(idType, idNumber, accountName, dob) : null;
  if (dojah && dojah.result !== "unavailable") return dojah;
  const first = dojah ?? prem ?? kora;
  if (first && first.result !== "unavailable") return first;
  if (!smileEnabled()) return first ?? { result: "unavailable", detail: "No automatic check is set up." };
  const second = await smileCheck(idType, idNumber, accountName, dob);
  return second.result === "unavailable" && first ? { result: "unavailable", detail: `${first.detail} ${second.detail}` } : second;
}

/** Compare a record's name and date of birth with the member's. */
function compare(idType: string, source: string, accountName: string, dob: string, e: Entity): IdCheck {
  const nameOk = namesMatch(accountName, e);
  const recordDob = normaliseDob(e.date_of_birth ?? e.dob ?? e.birthdate);
  const dobOk = recordDob === dob;
  if (nameOk && dobOk) return { result: "match", detail: `${idType} record matches the account name and date of birth (${source}).` };
  const why = [!nameOk && "the name on the record is different", !dobOk && (recordDob ? "the date of birth is different" : "the record has no readable date of birth")].filter(Boolean).join(" and ");
  return { result: "mismatch", detail: `${idType} found (${source}), but ${why}.` };
}

/** Korapay Identity: the record's names and date of birth come back and are compared here with the same rules as the others. */
async function korapayCheck(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  try {
    const res = await fetch(`https://api.korapay.com/merchant/api/v1/identities/ng/${idType === "NIN" ? "nin" : "bvn"}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${koraKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id: idNumber, verification_consent: true }),
      signal: AbortSignal.timeout(20_000),
    });
    const b = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: Entity | null } | null;
    if (res.ok && b?.status && b.data && typeof b.data === "object") return compare(idType, "Korapay", accountName, dob, b.data);
    const msg = String(b?.message ?? "");
    if (res.status === 404 || /not\s*found|no record|invalid (nin|bvn|id)/i.test(msg)) return { result: "not_found", detail: `No ${idType} record was found for that number (Korapay).` };
    return { result: "unavailable", detail: `Korapay Identity: ${(msg || `answered ${res.status}`).slice(0, 120)}.` };
  } catch (err) {
    return { result: "unavailable", detail: `Korapay Identity unavailable (${err instanceof Error ? err.name : "error"}).` };
  }
}

/**
 * Prembly basic NIN / BVN lookup (POST /api/v1/verification/api/nin_basic/ or bvn_basic/, body { number }). Prembly answers HTTP 200
 * even when nothing is found: response_code "00" = found, "01" = not found / invalid; anything else (02 source down, 03/04 wallet,
 * 403 account not verified yet) is "unavailable" so the next source or a KYC admin takes over. Field names vary by endpoint
 * (firstName / first_name / firstname …), so all the usual spellings are read.
 */
async function premblyCheck(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  try {
    const res = await fetch(`https://api.prembly.com/api/v1/verification/api/${idType === "NIN" ? "nin_basic" : "bvn_basic"}/`, {
      method: "POST",
      headers: { "X-API-Key": premblyKey(), "Content-Type": "application/json" },
      body: JSON.stringify({ number: idNumber }),
      signal: AbortSignal.timeout(20_000),
    });
    const b = (await res.json().catch(() => null)) as { response_code?: string; message?: string; detail?: string; data?: Record<string, unknown> | null } | null;
    const code = String(b?.response_code ?? "");
    if (code === "01") return { result: "not_found", detail: `No ${idType} record was found for that number (Prembly).` };
    if (code !== "00" || !b?.data || typeof b.data !== "object") return { result: "unavailable", detail: `Prembly: ${String(b?.message ?? b?.detail ?? `answered ${res.status}`).slice(0, 120)}.` };
    const d = b.data;
    const t = (...keys: string[]) => keys.map((k) => d[k]).find((v) => typeof v === "string" && v.trim()) as string | undefined;
    return compare(idType, "Prembly", accountName, dob, {
      first_name: t("firstName", "first_name", "firstname"),
      middle_name: t("middleName", "middle_name", "middlename"),
      last_name: t("lastName", "last_name", "lastname", "surname"),
      date_of_birth: t("dateOfBirth", "date_of_birth", "birthdate", "dob"),
    });
  } catch (err) {
    return { result: "unavailable", detail: `Prembly unavailable (${err instanceof Error ? err.name : "error"}).` };
  }
}

async function dojahCheck(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  const path = idType === "NIN" ? `/api/v1/kyc/nin?nin=${idNumber}` : `/api/v1/kyc/bvn/full?bvn=${idNumber}`;
  try {
    const res = await fetch(BASE() + path, {
      headers: { AppId: process.env.DOJAH_APP_ID!, Authorization: process.env.DOJAH_SECRET_KEY! },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status === 404) return { result: "not_found", detail: `No ${idType} record was found for that number.` };
    if (!res.ok) return { result: "unavailable", detail: `Automatic check unavailable (Dojah answered ${res.status}).` };
    const body = (await res.json()) as { entity?: Entity; error?: string };
    const e = body.entity;
    if (!e || typeof e !== "object") return { result: "not_found", detail: body.error ? `Dojah: ${String(body.error).slice(0, 120)}` : `No ${idType} record was found for that number.` };
    return compare(idType, "Dojah", accountName, dob, e);
  } catch (err) {
    return { result: "unavailable", detail: `Automatic check unavailable (${err instanceof Error ? err.name : "error"}).` };
  }
}

/**
 * Smile ID Enhanced KYC: the record's full name and date of birth come back and are compared here with the same rules as Dojah.
 * Signature = base64 HMAC-SHA256 of timestamp + partner id + "sid_request", keyed with the API key.
 */
/** Ghana Card numbers as Smile ID expects them: GHA-123456789-0. */
const ghanaCard = (n: string) => n.replace(/-/g, "").toUpperCase().replace(/^GHA(\d{9})(\d)$/, "GHA-$1-$2");

async function smileCheck(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  const base = (process.env.SMILE_BASE_URL || "https://api.smileidentity.com/v1").replace(/\/$/, "");
  const partner = process.env.SMILE_PARTNER_ID!;
  const timestamp = new Date().toISOString();
  const signature = createHmac("sha256", process.env.SMILE_API_KEY!).update(timestamp + partner + "sid_request").digest("base64");
  const [firstName = "", ...rest] = accountName.trim().split(/\s+/);
  try {
    const res = await fetch(`${base}/id_verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source_sdk: "rest_api", source_sdk_version: "2.0.0", partner_id: partner, timestamp, signature, country: SMILE_ID[idType]![0],
        id_type: SMILE_ID[idType]![1], id_number: idType === "Ghana Card" ? ghanaCard(idNumber) : idNumber, first_name: firstName, last_name: rest.join(" "), dob,
        partner_params: { job_id: `kyc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, user_id: "member", job_type: 5 },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return { result: "unavailable", detail: `Smile ID answered ${res.status}.` };
    const b = (await res.json()) as { ResultCode?: string; ResultText?: string; FullName?: string; DOB?: string };
    if (b.ResultCode === "1013") return { result: "not_found", detail: `No ${idType} record was found for that number (Smile ID).` };
    if (b.ResultCode !== "1012" || !b.FullName) return { result: "unavailable", detail: `Smile ID: ${String(b.ResultText ?? "no answer").slice(0, 120)}.` };
    const parts = b.FullName.trim().split(/\s+/);
    return compare(idType, "Smile ID", accountName, dob, { first_name: parts[0], middle_name: parts.slice(1, -1).join(" "), last_name: parts.length > 1 ? parts.at(-1) : undefined, dob: b.DOB });
  } catch (err) {
    return { result: "unavailable", detail: `Smile ID unavailable (${err instanceof Error ? err.name : "error"}).` };
  }
}

// ---------- Agent application checks (Korapay Identity, owner's choice 26 Nov 2026) ----------
// Agents are business customers of ours, so checking them is within the Korapay Identity Agreement (own customers' KYC/KYB).
// Each lookup is paid from the Korapay balance: phone ₦100, CAC ₦400 (Schedule 1). Never throws; the result is a note for the admin.

/** CAC registration types Korapay accepts: RC (company), BN (business name), IT (incorporated trustees). */
export const CAC_TYPES = { RC: "Company (RC)", BN: "Business name (BN)", IT: "Incorporated trustees (IT)" } as const;
export type CacType = keyof typeof CAC_TYPES;

async function koraIdentity(path: string, body: Record<string, unknown>): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(`https://api.korapay.com/merchant/api/v1/identities/ng/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${koraKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, verification_consent: true }),
      signal: AbortSignal.timeout(20_000),
    });
    const b = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
    if (res.ok && b?.status && b.data && typeof b.data === "object") return { ok: true, data: b.data as Record<string, unknown> };
    // Validation errors name the fields in data: { field: { message } }.
    const fields = b?.data && typeof b.data === "object" ? Object.values(b.data as Record<string, { message?: string }>).map((f) => f?.message).filter(Boolean) : [];
    return { ok: false, status: res.status, message: [b?.message ?? `answered ${res.status}`, ...fields].join(" ").slice(0, 200) };
  } catch (err) {
    return { ok: false, status: 0, message: `no answer (${err instanceof Error ? err.name : "error"})` };
  }
}

const text = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const pick = (d: Record<string, unknown>, keys: string[]) => keys.map((k) => text(d[k])).find(Boolean) ?? "";

/** A check's note for the admin, and whether Korapay answered it (an answered lookup is billed to us, so it's charged on). */
export type AgentCheck = { note: string; billed: boolean };
/** What each check costs us (Korapay Identity Agreement, Schedule 1), in kobo. Charged to the applicant only when billed. */
export const AGENT_CHECK_FEES = { phone: 10_000, cac: 40_000 } as const;

/** Is the member's phone registered in their own name? `phone` as stored (+234…). */
export async function checkAgentPhone(phone: string | null, accountName: string): Promise<AgentCheck> {
  if (!korapayIdEnabled()) return { note: "Phone check: not available (Korapay Identity is off).", billed: false };
  const digits = (phone ?? "").replace(/\D/g, "");
  const local = digits.startsWith("234") && digits.length === 13 ? `0${digits.slice(3)}` : digits.length === 11 && digits.startsWith("0") ? digits : null;
  if (!local) return { note: "Phone check: skipped (no Nigerian phone number on the account).", billed: false };
  const r = await koraIdentity("phone", { id: local });
  if (!r.ok) {
    return r.status === 404 || /not\s*found|no record/i.test(r.message)
      ? { note: `Phone check: no record found for ${local}.`, billed: true }
      : { note: `Phone check: Korapay couldn't answer (${r.message}).`, billed: false };
  }
  const d = r.data;
  const record: Entity = {
    first_name: pick(d, ["first_name", "firstname"]), middle_name: pick(d, ["middle_name", "middlename"]), last_name: pick(d, ["last_name", "lastname", "surname"]),
  };
  const onRecord = [record.first_name, record.middle_name, record.last_name].filter(Boolean).join(" ") || "no name returned";
  return {
    billed: true,
    note: namesMatch(accountName, record)
      ? `Phone check ✅ ${local} is registered to ${onRecord}, matching the account name.`
      : `Phone check ⚠ ${local} is registered to "${onRecord}", not the account name "${accountName}". Ask before approving.`,
  };
}

/** The business registration (CAC) the applicant gave: does it exist, and what does CAC say about it? */
export async function checkAgentBusiness(type: CacType, number: string): Promise<AgentCheck> {
  if (!korapayIdEnabled()) return { note: "Business check: not available (Korapay Identity is off).", billed: false };
  const id = number.replace(/^(RC|BN|IT)\s*/i, "").replace(/\s/g, "");
  if (!/^\d{1,10}$/.test(id)) return { note: `Business check: skipped ("${number}" isn't a CAC number).`, billed: false };
  const r = await koraIdentity("cac", { id, registration_type: type });
  if (!r.ok) {
    return r.status === 404 || /not\s*found|no record/i.test(r.message)
      ? { note: `Business check ⚠ no CAC record found for ${type} ${id}.`, billed: true }
      : { note: `Business check: Korapay couldn't answer (${r.message}).`, billed: false };
  }
  const d = r.data;
  const name = pick(d, ["company_name", "business_name", "name", "approved_name"]);
  const status = pick(d, ["status", "company_status"]);
  const date = pick(d, ["registration_date", "date_of_registration", "date_registered"]);
  const address = pick(d, ["address", "registered_address", "branch_address"]);
  return { billed: true, note: `Business check ✅ CAC ${type} ${id}: ${name || "name not returned"}${status ? ` · status ${status}` : ""}${date ? ` · registered ${date}` : ""}${address ? ` · ${address}` : ""}.`.slice(0, 400) };
}
