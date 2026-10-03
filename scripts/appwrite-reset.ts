/**
 * DANGER: deletes the whole Appwrite database, recreates the tables and loads demo data.
 *   npm run db:reset -- --yes            recreate and load demo data
 *   npm run db:reset -- --yes --empty    recreate with NO demo data (use before going live, then run create-admin)
 */
import "./load-env.ts";
import { spawnSync } from "node:child_process";
import { call, DB } from "../src/server/appwrite.ts";

if (!process.argv.includes("--yes")) {
  console.error(`This DELETES database "${DB()}" and everything in it. Re-run with:  npm run db:reset -- --yes`);
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("Refusing to reset when NODE_ENV=production.");
  process.exit(1);
}

try {
  await call("DELETE", `/tablesdb/${DB()}`);
  console.log("deleted database");
} catch {
  console.log("no existing database to delete");
}
const scripts = process.argv.includes("--empty") ? ["appwrite-setup.ts"] : ["appwrite-setup.ts", "appwrite-seed.ts"];
for (const script of scripts) {
  const r = spawnSync(process.execPath, [`scripts/${script}`], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
