/**
 * Create the Appwrite database, tables, columns and indexes. Safe to re-run: only missing pieces are created.
 *   npm run db:setup
 */
import "./load-env.ts";
import { AppwriteError, call, DB, PREFIX } from "../src/server/appwrite.ts";
import { tables, type Col } from "../src/server/schema.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const base = () => `/tablesdb/${DB()}`;

async function exists(path: string): Promise<boolean> {
  try {
    await call("GET", path);
    return true;
  } catch (e) {
    if (e instanceof AppwriteError && e.code === 404) return false;
    throw e;
  }
}

function columnBody(c: Col) {
  const body: Record<string, unknown> = { key: c.key, required: !!c.required };
  if (c.type === "string") body.size = c.size; // "mediumtext" takes no size
  return body;
}

async function waitAvailable(table: string, what: "columns" | "indexes") {
  for (let i = 0; i < 180; i++) {
    const r = await call<Record<string, { key: string; status: string; error?: string }[]>>("GET", `${base()}/tables/${table}/${what}`);
    const items = r[what] ?? [];
    const failed = items.find((x) => x.status === "failed");
    if (failed) throw new Error(`${table}.${failed.key} failed: ${failed.error}`);
    if (items.every((x) => x.status === "available")) return;
    await sleep(1000);
  }
  throw new Error(`Timed out waiting for ${table} ${what}`);
}

async function main() {
  if (!(await exists(base()))) {
    await call("POST", "/tablesdb", { databaseId: DB(), name: "Wealthora" });
    console.log(`created database ${DB()}`);
  }
  for (const [baseName, def] of Object.entries(tables)) {
    const name = PREFIX() + baseName;
    if (!(await exists(`${base()}/tables/${name}`))) {
      await call("POST", `${base()}/tables`, { tableId: name, name, permissions: [], rowSecurity: false });
      console.log(`created table ${name}`);
    }
    const have = new Set((await call<{ columns: { key: string }[] }>("GET", `${base()}/tables/${name}/columns`)).columns.map((c) => c.key));
    for (const c of def.columns) {
      if (have.has(c.key)) continue;
      await call("POST", `${base()}/tables/${name}/columns/${c.type}`, columnBody(c));
    }
    await waitAvailable(name, "columns");
    const haveIdx = new Set((await call<{ indexes: { key: string }[] }>("GET", `${base()}/tables/${name}/indexes`)).indexes.map((x) => x.key));
    for (const ix of def.indexes) {
      if (haveIdx.has(ix.key)) continue;
      await call("POST", `${base()}/tables/${name}/indexes`, { key: ix.key, type: ix.type, columns: ix.columns });
    }
    await waitAvailable(name, "indexes");
    console.log(`ready: ${name} (${def.columns.length} columns, ${def.indexes.length} indexes)`);
  }
  console.log("Appwrite database is ready.");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
