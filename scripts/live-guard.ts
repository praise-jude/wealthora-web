/**
 * Stops scripts that delete data or load demo accounts from running against a live database by mistake (for example when
 * .env.local points at the production Neon database). Allowed: a database on this computer, or test tables (TABLE_PREFIX).
 * To run one on a remote database on purpose, add --live to the command.
 */
import { PREFIX } from "../src/server/appwrite.ts";

export function refuseLive(what: string) {
  if (PREFIX() || process.argv.includes("--live")) return;
  let host = "";
  try {
    host = new URL(process.env.DATABASE_URL ?? "").hostname;
  } catch {
    return;
  }
  if (["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "db"].includes(host)) return;
  console.error(`Refusing to ${what}: DATABASE_URL points at ${host}, which looks like a live database.`);
  console.error("Use a local database or TABLE_PREFIX=t_, or add --live if you really mean the live one.");
  process.exit(1);
}
