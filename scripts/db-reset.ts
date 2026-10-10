/**
 * DANGER: deletes the app's tables and rebuilds them (optionally with demo data).
 *   npm run db:reset -- --yes            recreate and load demo data
 *   npm run db:reset -- --yes --empty    recreate with NO demo data (use before going live, then run create-admin)
 * With TABLE_PREFIX=t_ it only touches the prefixed test copies, never the real tables.
 */
import "./load-env.ts";
import { spawnSync } from "node:child_process";
import { getDriver } from "../src/server/sql.ts";
import { PREFIX } from "../src/server/appwrite.ts";
import { tables } from "../src/server/schema.ts";
import { refuseLive } from "./live-guard.ts";

if (!process.argv.includes("--yes")) {
  console.error(`This DELETES ${PREFIX() ? `the "${PREFIX()}" test tables` : "ALL Wealthora tables"} and their data. Re-run with:  npm run db:reset -- --yes`);
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to reset when NODE_ENV=production.");
  process.exit(1);
}

refuseLive("delete every table");
const driver = await getDriver();
for (const t of Object.keys(tables)) await driver.query(`DROP TABLE IF EXISTS "${PREFIX()}${t}" CASCADE`);
console.log(PREFIX() ? `deleted test tables with prefix ${PREFIX()}` : "deleted all tables");

const scripts = process.argv.includes("--empty") ? ["db-setup.ts"] : ["db-setup.ts", "db-seed.ts"];
for (const script of scripts) {
  const r = spawnSync(process.execPath, [`scripts/${script}`], { stdio: "inherit", env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
process.exit(0);
