import "server-only";
import { get, listAll, newId, nowIso, op, Q, transact, update, withLock } from "./appwrite";
import { realBalance } from "./betting";
import { getSettings } from "./settings";

/**
 * Paid ID Verification for customers (owner's choice, 26 Nov 2026): a member pays from their Funding wallet to check a NIN, BVN,
 * phone number or CAC business through Prembly (prembly.com, PREMBLY_API_KEY), and gets a printable Wealthora verification report.
 *
 * Prembly only, never Korapay: the Korapay Identity Agreement (clause 2.2) forbids offering its checks to the public without
 * Korapay's written consent. Off until the owner sets prices in Admin → Settings → Business (0 = not sold), which they do only
 * once Prembly has confirmed in writing that public checks are allowed.
 *
 * Money first, then the lookup: the wallet is debited (ledger ic<id>) with the check row in one transaction, under the wallet
 * lock. Prembly's answer then marks it verified (code 00) or not found (01; charged, as Prembly bills a failed lookup), or anything
 * else (source down, Prembly wallet empty, account not verified, no answer) refunds it once (ledger ir<id>).
 */

export type IdKind = "nin" | "bvn" | "phone" | "cac";
export const CAC_COMPANY_TYPES = ["RC", "BN", "IT"] as const;

type KindDef = { label: string; price: "idPriceNin" | "idPriceBvn" | "idPricePhone" | "idPriceCac"; path: string; check: (n: string) => string | null };
export const ID_KINDS: Record<IdKind, KindDef> = {
  nin: { label: "NIN", price: "idPriceNin", path: "nin_basic", check: (n) => (/^\d{11}$/.test(n) ? null : "A NIN has 11 digits.") },
  bvn: { label: "BVN", price: "idPriceBvn", path: "bvn_basic", check: (n) => (/^\d{11}$/.test(n) ? null : "A BVN has 11 digits.") },
  phone: { label: "Phone number", price: "idPricePhone", path: "phone", check: (n) => (/^0[789]\d{9}$/.test(n) ? null : "Enter a Nigerian mobile number like 08031234567.") },
  cac: { label: "CAC business", price: "idPriceCac", path: "cac_basic", check: (n) => (/^\d{1,10}$/.test(n) ? null : "Enter the CAC number as digits, e.g. 1234567.") },
};
/** Most checks one member can run in 24 hours (stops anyone trawling numbers). */
const DAILY_MAX = 20;

const premblyKey = () => (process.env.PREMBLY_API_KEY ?? "").trim();
const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

/** Prices in kobo for each check that is on sale (price above 0 and Prembly connected). Empty = the service is off. */
export async function idPrices(): Promise<Partial<Record<IdKind, number>>> {
  if (!premblyKey()) return {};
  const s = await getSettings();
  const out: Partial<Record<IdKind, number>> = {};
  for (const [k, def] of Object.entries(ID_KINDS) as [IdKind, KindDef][]) if (s[def.price] > 0) out[k] = Math.round(s[def.price] * 100);
  return out;
}

/** Turn what a member typed into the number we send: digits only, phone in local 0… form, CAC without its RC/BN/IT prefix. */
export function cleanNumber(kind: IdKind, raw: string): string {
  const t = raw.trim().toUpperCase().replace(/^(RC|BN|IT)\s*/, "");
  const d = t.replace(/\D/g, "");
  if (kind === "phone" && d.startsWith("234") && d.length === 13) return `0${d.slice(3)}`;
  return d;
}
const mask = (n: string) => (n.length > 4 ? `${"•".repeat(n.length - 4)}${n.slice(-4)}` : n);

type Field = [string, string];
export type IdResult = { fields: Field[]; photo: string | null };

/** The readable parts of Prembly's answer, by kind. Field names differ between endpoints, so the usual spellings are all tried. */
function readResult(kind: IdKind, d: Record<string, unknown>): IdResult {
  const v = (...keys: string[]) => {
    for (const k of keys) {
      const x = d[k];
      if ((typeof x === "string" && x.trim()) || typeof x === "number") return String(x).trim();
    }
    return "";
  };
  const rows: Field[] =
    kind === "cac"
      ? [
          ["Business name", v("company_name", "companyName", "name")],
          ["Registration", [v("company_type", "companyType"), v("rc_number", "rcNumber", "registration_number")].filter(Boolean).join(" ")],
          ["Status", v("company_status", "status")],
          ["Registered on", v("registrationDate", "registration_date", "date_of_registration")],
          ["Address", v("company_address", "address", "branchAddress")],
          ["State", [v("lga"), v("state")].filter(Boolean).join(", ")],
          ["Email", v("email_address", "email")],
        ]
      : [
          ["First name", v("firstName", "first_name", "firstname")],
          ["Middle name", v("middleName", "middle_name", "middlename")],
          ["Last name", v("lastName", "last_name", "lastname", "surname")],
          ["Date of birth", v("dateOfBirth", "date_of_birth", "birthdate", "dob")],
          ["Gender", v("gender")],
          ["Phone", v("phoneNumber", "phone_number", "telephoneno", "phone")],
          ["State of origin", v("stateOfOrigin", "state_of_origin", "self_origin_state")],
        ];
  const photoRaw = v("photo", "image", "base64Image");
  const photo = photoRaw ? (photoRaw.startsWith("data:image/") ? photoRaw : `data:image/jpeg;base64,${photoRaw}`) : null;
  return { fields: rows.filter(([, x]) => x), photo: photo && photo.length < 400_000 ? photo : null };
}

type Answer = { outcome: "verified" | "not_found"; result: IdResult; reference: string | null } | { outcome: "failed"; reason: string };

async function askPrembly(kind: IdKind, number: string, companyType: string): Promise<Answer> {
  const body = kind === "cac" ? { rc_number: number, company_type: companyType } : { number };
  try {
    const res = await fetch(`https://api.prembly.com/api/v1/verification/api/${ID_KINDS[kind].path}/`, {
      method: "POST",
      headers: { "X-API-Key": premblyKey(), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const b = (await res.json().catch(() => null)) as { response_code?: string; message?: string; detail?: string; data?: unknown; verification?: { reference?: string } } | null;
    const code = String(b?.response_code ?? "");
    const reference = b?.verification?.reference ? String(b.verification.reference).slice(0, 80) : null;
    if (code === "00" && b?.data && typeof b.data === "object") return { outcome: "verified", result: readResult(kind, b.data as Record<string, unknown>), reference };
    if (code === "01") return { outcome: "not_found", result: { fields: [], photo: null }, reference };
    console.error(`[idservice] ${kind}: Prembly ${res.status} ${code} ${String(b?.message ?? b?.detail ?? "").slice(0, 160)}`);
    return { outcome: "failed", reason: "The checking service couldn't answer right now" };
  } catch (e) {
    console.error(`[idservice] ${kind}: ${e instanceof Error ? e.message : e}`);
    return { outcome: "failed", reason: "The checking service didn't answer" };
  }
}

export type CheckOutcome = { ok: true; id: string; message: string } | { ok: false; error: string };

/** Run one paid check for a member. */
export async function runIdCheck(userId: string, kind: IdKind, rawNumber: string, companyType = ""): Promise<CheckOutcome> {
  const def = ID_KINDS[kind];
  if (!def) return { ok: false, error: "Choose what to verify." };
  const price = (await idPrices())[kind];
  if (!price) return { ok: false, error: `${def.label} checks aren't available right now.` };
  const number = cleanNumber(kind, rawNumber);
  const bad = def.check(number);
  if (bad) return { ok: false, error: bad };
  if (kind === "cac" && !(CAC_COMPANY_TYPES as readonly string[]).includes(companyType)) return { ok: false, error: "Choose the registration type: RC, BN or IT." };

  const id = newId();
  const taken = await withLock(`funding:${userId}`, async (): Promise<string | null> => {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const today = await listAll<{ x?: string }>("id_checks", [Q.equal("user_id", userId), Q.gt("created_at", since), Q.limit(DAILY_MAX + 1), Q.select([])]);
    if (today.length >= DAILY_MAX) return `You can run up to ${DAILY_MAX} checks a day. Try again tomorrow.`;
    const balance = await realBalance(userId);
    if (balance < price) return `This check costs ${naira(price)}. Your wallet has ${naira(balance)}.`;
    const at = nowIso();
    await transact([
      op.create("id_checks", id, { user_id: userId, kind, number: mask(kind === "cac" ? `${companyType}${number}` : number), status: "pending", price, result: null, reference: null, created_at: at }),
      op.create("ledger_entries", `ic${id}`, { user_id: userId, wallet: "funding", amount: -price, kind: "id_check", status: "completed", ref: `IDV-${id}`, description: `ID Verification: ${def.label} ${mask(number)}`, provider: "prembly", created_at: at }),
    ]);
    return null;
  });
  if (taken) return { ok: false, error: taken };

  const a = await askPrembly(kind, number, companyType);
  if (a.outcome === "failed") {
    const at = nowIso();
    await transact([
      op.update("id_checks", id, { status: "failed", result: JSON.stringify({ fields: [], photo: null, note: a.reason }) }),
      op.create("ledger_entries", `ir${id}`, { user_id: userId, wallet: "funding", amount: price, kind: "id_check_refund", status: "completed", ref: `IDV-${id}-R`, description: `Refund: ${def.label} check didn't go through`, provider: "prembly", created_at: at }),
    ]);
    return { ok: false, error: `${a.reason}, so ${naira(price)} is back in your wallet. Please try again later.` };
  }
  await update("id_checks", id, { status: a.outcome, result: JSON.stringify(a.result), reference: a.reference });
  return a.outcome === "verified"
    ? { ok: true, id, message: `${def.label} verified. Your report is ready to view and print.` }
    : { ok: true, id, message: `No record was found for that ${def.label}. Check the number: the search is charged even when nothing is found.` };
}

export type IdCheckView = { id: string; kind: IdKind; label: string; number: string; status: string; price: number; result: IdResult & { note?: string }; reference: string | null; createdAt: string };
type Row = { $id: string; user_id: string; kind: IdKind; number: string; status: string; price: number; result: string | null; reference: string | null; created_at: string };
const view = (r: Row): IdCheckView => {
  let result: IdResult & { note?: string } = { fields: [], photo: null };
  try {
    if (r.result) result = JSON.parse(r.result);
  } catch {
    // keep the empty result
  }
  return { id: r.$id, kind: r.kind, label: ID_KINDS[r.kind]?.label ?? r.kind, number: r.number, status: r.status, price: r.price, result, reference: r.reference, createdAt: r.created_at };
};

/** A member's own check (for the report page), or null. */
export async function idCheckFor(userId: string, id: string): Promise<IdCheckView | null> {
  const r = await get<Row>("id_checks", id).catch(() => null);
  return r && r.user_id === userId ? view({ ...r, $id: id }) : null;
}

/** A member's recent checks, newest first. */
export async function myIdChecks(userId: string, limit = 20): Promise<IdCheckView[]> {
  const rows = await listAll<Row>("id_checks", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map(view);
}
