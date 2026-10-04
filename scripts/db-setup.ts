/**
 * Create the tables, columns and indexes in Postgres. Safe to re-run: it only adds what is missing.
 *   npm run db:setup
 * Uses DATABASE_URL (Neon connection string). With TABLE_PREFIX=t_ it works on its own test copies of every table.
 */
import "./load-env.ts";
import { getDriver } from "../src/server/sql.ts";
import { PREFIX } from "../src/server/appwrite.ts";
import { tables, type Col } from "../src/server/schema.ts";

const SQL_TYPE: Record<Col["type"], (c: Col) => string> = {
  string: (c) => `varchar(${c.size ?? 255})`,
  mediumtext: () => "text",
  integer: () => "bigint",
  boolean: () => "boolean",
  datetime: () => "timestamptz",
  bytea: () => "bytea",
};
const q = (name: string) => `"${name}"`;

const driver = await getDriver();
export async function setup() {
  const prefix = PREFIX();
  for (const [name, def] of Object.entries(tables)) {
    const t = q(prefix + name);
    const cols = def.columns.map((c) => `${q(c.key)} ${SQL_TYPE[c.type](c)}${c.required ? " NOT NULL" : ""}`);
    await driver.query(
      `CREATE TABLE IF NOT EXISTS ${t} (id text PRIMARY KEY, seq bigserial, _created_at timestamptz NOT NULL DEFAULT now(), _updated_at timestamptz NOT NULL DEFAULT now(), ${cols.join(", ")})`,
    );
    // Columns added after the table was first created (nullable, so existing rows are fine).
    for (const c of def.columns) await driver.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${q(c.key)} ${SQL_TYPE[c.type](c)}`);
    // A text column that now needs more room (never narrower, so no data can be cut off).
    for (const c of def.columns) {
      if (c.type !== "string" || !c.size) continue;
      const cur = await driver.query<{ n: number | null }>(`SELECT character_maximum_length AS n FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`, [prefix + name, c.key]);
      const have = cur.rows[0]?.n;
      if (have && have < c.size) await driver.query(`ALTER TABLE ${t} ALTER COLUMN ${q(c.key)} TYPE varchar(${c.size})`);
    }
    await driver.query(`CREATE INDEX IF NOT EXISTS ${q(`${prefix}${name}_seq`)} ON ${t} (seq)`);
    for (const ix of def.indexes) {
      if (ix.type === "fulltext") continue;
      const idxName = q(`${prefix}${name}_${ix.key}`.slice(0, 62));
      await driver.query(`CREATE ${ix.type === "unique" ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${idxName} ON ${t} (${ix.columns.map(q).join(", ")})`);
    }
    console.log(`ready: ${prefix}${name} (${def.columns.length} columns, ${def.indexes.length} indexes)`);
  }
  console.log("Database is ready.");
}
await setup();
process.exit(0);
