/**
 * Remove demo/test data from the LIVE database but keep the platform setup:
 * the owner account(s) with an admin role, company crypto wallets, settings, articles and the property catalogue.
 *
 *   npm run wipe-demo               shows what would be deleted
 *   npm run wipe-demo -- --yes      deletes it
 */
import "./load-env.ts";
import { listAll, count, remove, Q } from "../src/server/appwrite.ts";
import { tables } from "../src/server/schema.ts";

const KEEP = new Set(["crypto_wallets", "settings", "articles", "properties"]);
const go = process.argv.includes("--yes");

const admins = await listAll<{ email: string; role: string }>("users", [Q.notEqual("role", "user"), Q.select(["email", "role"])]);
const keepIds = new Set(admins.filter((a) => a.email === (process.env.OWNER_EMAIL ?? "info.wealthora010@gmail.com")).map((a) => a.$id));
console.log(`keeping user(s): ${admins.filter((a) => keepIds.has(a.$id)).map((a) => a.email).join(", ") || "NONE"}`);
if (!keepIds.size) {
  console.error("Owner account not found, refusing to wipe.");
  process.exit(1);
}

for (const t of Object.keys(tables)) {
  if (KEEP.has(t)) continue;
  const rows = await listAll<{ $id: string }>(t, [Q.select([])]);
  const del = t === "users" ? rows.filter((r) => !keepIds.has(r.$id)) : rows;
  console.log(`${t.padEnd(20)} ${String(del.length).padStart(5)} rows${go ? " deleting" : ""}`);
  if (go) {
    for (let i = 0; i < del.length; i += 20) await Promise.all(del.slice(i, i + 20).map((r) => remove(t, r.$id).catch(() => {})));
  }
}
if (go) console.log("users left:", await count("users"));
