/**
 * Runs before `next build` on Vercel only: creates any missing tables/columns (never deletes or changes data),
 * then loads the demo fixtures if the sportsbook has none. Skipped on your own computer and in Docker builds.
 */
import { execFileSync } from "node:child_process";

if (!process.env.VERCEL) {
  console.log("predeploy: not on Vercel, skipping database setup.");
} else if (!process.env.DATABASE_URL) {
  console.log("predeploy: DATABASE_URL is not set for this environment, skipping database setup.");
} else {
  const run = (script: string, ...args: string[]) => execFileSync(process.execPath, [script, ...args], { stdio: "inherit" });
  run("scripts/db-setup.ts");
  run("scripts/seed-fixtures.ts", "--once");
}
