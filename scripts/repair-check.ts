/**
 * Read-only: the latest Auto-repair run and every check that needs a person (warn / error). Writes nothing.
 *   npm run check:repair
 */
import "./load-env.ts";
import { list, Q } from "../src/server/appwrite.ts";

type Item = { check: string; state: string; detail: string };
const { rows } = await list<{ at: string; items: string; warnings: number; errors: number }>("repair_runs", [Q.desc("at"), Q.limit(1)]);
const r = rows[0];
if (!r) {
  console.log("No Auto-repair runs yet.");
  process.exit(0);
}
const items = JSON.parse(r.items) as Item[];
console.log(`Latest run ${r.at}: ${r.warnings} warning(s), ${r.errors} error(s)`);
for (const i of items.filter((x) => x.state === "warn" || x.state === "error")) console.log(`  [${i.state}] ${i.check}: ${i.detail}`);
process.exit(0);
