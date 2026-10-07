/**
 * Automatic identity checks against Nigerian records through Dojah (dojah.io): NIN and BVN lookups. Switched on by
 * DOJAH_APP_ID and DOJAH_SECRET_KEY; DOJAH_BASE_URL can point at Dojah's sandbox (https://sandbox.dojah.io) or a mock.
 *
 * The full ID number is sent to Dojah for the lookup only and is never stored here. A submission is approved automatically
 * only when BOTH the name and the date of birth match the record; anything else goes to a KYC admin with the reason.
 */
const BASE = () => (process.env.DOJAH_BASE_URL || "https://api.dojah.io").replace(/\/$/, "");
export const idCheckEnabled = () => Boolean(process.env.DOJAH_APP_ID && process.env.DOJAH_SECRET_KEY);
export const AUTO_ID_TYPES = ["NIN", "BVN"];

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

/** Look the ID up and compare it with the member's name and date of birth. Never throws. */
export async function checkIdentity(idType: string, idNumber: string, accountName: string, dob: string): Promise<IdCheck> {
  if (!idCheckEnabled() || !AUTO_ID_TYPES.includes(idType)) return { result: "unavailable", detail: "No automatic check for this ID type." };
  if (!/^\d{11}$/.test(idNumber)) return { result: "not_found", detail: `${idType} numbers have 11 digits.` };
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
    const nameOk = namesMatch(accountName, e);
    const recordDob = normaliseDob(e.date_of_birth ?? e.dob ?? e.birthdate);
    const dobOk = recordDob === dob;
    if (nameOk && dobOk) return { result: "match", detail: `${idType} record matches the account name and date of birth.` };
    const why = [!nameOk && "the name on the record is different", !dobOk && (recordDob ? "the date of birth is different" : "the record has no readable date of birth")].filter(Boolean).join(" and ");
    return { result: "mismatch", detail: `${idType} found, but ${why}.` };
  } catch (err) {
    return { result: "unavailable", detail: `Automatic check unavailable (${err instanceof Error ? err.name : "error"}).` };
  }
}
