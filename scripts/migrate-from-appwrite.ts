/**
 * One-time copy of your data from Appwrite into Postgres (run it once Appwrite lets you read again).
 *
 *   npm run migrate-from-appwrite              shows how many rows each table has (nothing is copied)
 *   npm run migrate-from-appwrite -- --yes     copies everything that is not already in Postgres
 *
 * Needs the old settings in .env.local: APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID, APPWRITE_API_KEY (and APPWRITE_DATABASE_ID, default "wealthora"),
 * plus the new DATABASE_URL. Row ids, ownership links, balances, password hashes, sessions and audit history carry over unchanged.
 *
 * It is safe to run after you have already started using Postgres: rows that already exist (same id) are skipped, and a person who
 * already has an account here (same email, for example the admin you created) is matched up, so their old history is attached to
 * the account you already have instead of creating a duplicate.
 */
import "./load-env.ts";
import { create, first, isConflict, Q } from "../src/server/appwrite.ts";
import { tables } from "../src/server/schema.ts";

const endpoint = (process.env.APPWRITE_ENDPOINT ?? "").replace(/\/$/, "");
const project = process.env.APPWRITE_PROJECT_ID ?? "";
const key = process.env.APPWRITE_API_KEY ?? "";
const dbId = process.env.APPWRITE_DATABASE_ID || "wealthora";
if (!endpoint || !project || !key) {
  console.error("Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY (the old Appwrite details) in .env.local first.");
  process.exit(1);
}
const go = process.argv.includes("--yes");
/** Columns that point at a user, so they can be re-pointed when a person already has an account here. */
const USER_REFS = ["user_id", "referred_by", "actor_id", "created_by", "decided_by", "first_approver_id", "reviewed_by", "paid_by", "applied_by", "updated_by"];

async function rest<T>(path: string): Promise<T> {
  const res = await fetch(endpoint + path, { headers: { "X-Appwrite-Project": project, "X-Appwrite-Key": key }, signal: AbortSignal.timeout(30_000) });
  const body = (await res.json()) as T & { message?: string };
  if (!res.ok) throw new Error(`Appwrite said: ${(body as { message?: string }).message ?? res.status}`);
  return body;
}
const queries = (qs: object[]) => qs.map((x) => "queries[]=" + encodeURIComponent(JSON.stringify(x))).join("&");

const remap = new Map<string, string>(); // old user id -> id of the account that already exists here
let copied = 0;
let skipped = 0;
for (const name of Object.keys(tables)) {
  if (name === "media" || name === "locks") continue; // photos were in an Appwrite bucket (re-upload in Admin → Content); locks are short-lived
  const rows: Record<string, unknown>[] = [];
  try {
    for (let offset = 0; ; offset += 100) {
      const page = await rest<{ rows: Record<string, unknown>[] }>(
        `/tablesdb/${dbId}/tables/${name}/rows?${queries([{ method: "limit", values: [100] }, { method: "offset", values: [offset] }, { method: "orderAsc", attribute: "$sequence" }])}`,
      );
      rows.push(...page.rows);
      if (page.rows.length < 100) break;
    }
  } catch (e) {
    console.log(`  ${name.padEnd(20)} skipped (${(e as Error).message})`);
    continue;
  }
  console.log(`  ${name.padEnd(20)} ${String(rows.length).padStart(6)} rows`);
  if (!go) continue;

  const allowed = new Set(tables[name]!.columns.map((c) => c.key));
  let tCopied = 0;
  for (const r of rows) {
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) if (allowed.has(k)) data[k] = v;
    for (const c of USER_REFS) if (typeof data[c] === "string" && remap.has(data[c] as string)) data[c] = remap.get(data[c] as string);
    if (name === "users") {
      const same = await first<{ email: string }>("users", [Q.equal("email", String(data.email).toLowerCase())]);
      if (same && same.$id !== r.$id) {
        remap.set(String(r.$id), same.$id);
        skipped++;
        continue;
      }
    }
    try {
      await create(name, String(r.$id), data);
      tCopied++;
    } catch (e) {
      if (isConflict(e)) skipped++;
      else throw e;
    }
  }
  copied += tCopied;
}
console.log(go ? `\nCopied ${copied} rows, skipped ${skipped} that already existed.` : `\nRe-run with --yes to copy them.`);
process.exit(0);
