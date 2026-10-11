/**
 * Add only the prediction-engine tables' columns (the xG and closing-line-value additions) to Postgres.
 *
 * `npm run db:setup` does this for every table, but it runs ~106 tables one after another over a pooled Neon
 * connection and can be cut off by a shell timeout before it reaches these last tables. This runs the identical
 * statements db-setup.ts uses (CREATE TABLE IF NOT EXISTS, then ADD COLUMN IF NOT EXISTS per column, then the
 * indexes) for just the engine tables, so it is safe to re-run and changes nothing else.
 *   npm run db:migrate-engine
 */
import "./load-env.ts";
import { getDriver } from "../src/server/sql.ts";
import { PREFIX } from "../src/server/appwrite.ts";
import { tables, type Col } from "../src/server/schema.ts";

// Same mapping as scripts/db-setup.ts — kept in step with it.
const SQL_TYPE: Record<Col["type"], (c: Col) => string> = {
  string: (c) => `varchar(${c.size ?? 255})`,
  mediumtext: () => "text",
  integer: () => "bigint",
  boolean: () => "boolean",
  datetime: () => "timestamptz",
  bytea: () => "bytea",
};
const q = (name: string) => `"${name}"`;

const TARGETS = ["match_history", "engine_preds"];

const driver = await getDriver();
const prefix = PREFIX();
for (const name of TARGETS) {
  const def = tables[name];
  const t = q(prefix + name);
  const cols = def.columns.map((c) => `${q(c.key)} ${SQL_TYPE[c.type](c)}${c.required ? " NOT NULL" : ""}`);
  await driver.query(
    `CREATE TABLE IF NOT EXISTS ${t} (id text PRIMARY KEY, seq bigserial, _created_at timestamptz NOT NULL DEFAULT now(), _updated_at timestamptz NOT NULL DEFAULT now(), ${cols.join(", ")})`,
  );
  for (const c of def.columns) await driver.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${q(c.key)} ${SQL_TYPE[c.type](c)}`);
  for (const c of def.columns) {
    if (c.type !== "string" || !c.size) continue;
    const cur = await driver.query<{ n: number | null }>(
      `SELECT character_maximum_length AS n FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`,
      [prefix + name, c.key],
    );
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

// The engine's sync bookkeeping (engineSync) lives in settings.value as JSON and grows past the old 500-char cap, so
// saveSync (engine.ts) needs the column wider or every sync run fails with "value too long for varchar(500)". Widen it
// only if it is currently smaller than the schema says (safe to re-run; never shrinks).
{
  const def = tables.settings;
  const valueCol = def.columns.find((c) => c.key === "value")!;
  const want = valueCol.size ?? 255;
  const t = q(prefix + "settings");
  await driver.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${q("value")} ${SQL_TYPE[valueCol.type](valueCol)}`);
  const cur = await driver.query<{ n: number | null }>(
    `SELECT character_maximum_length AS n FROM information_schema.columns WHERE table_name = $1 AND column_name = 'value'`,
    [prefix + "settings"],
  );
  const have = cur.rows[0]?.n;
  if (!have || have < want) {
    await driver.query(`ALTER TABLE ${t} ALTER COLUMN ${q("value")} TYPE varchar(${want})`);
    console.log(`widened: ${prefix}settings.value -> varchar(${want})`);
  } else {
    console.log(`ok: ${prefix}settings.value already varchar(${have})`);
  }
}

// Read the columns back from the live database, so we can be sure the xG and CLV fields really exist.
const check = await driver.query<{ table_name: string; column_name: string; data_type: string }>(
  `SELECT table_name, column_name, data_type FROM information_schema.columns
     WHERE table_name IN ('match_history','engine_preds')
       AND column_name IN ('xgh','xga','open_odds','close_odds','open_at','closed_at')
     ORDER BY table_name, column_name`,
);
const want = ["xgh", "xga", "open_odds", "close_odds", "open_at", "closed_at"];
const got = new Set(check.rows.map((r) => r.column_name));
const missing = want.filter((c) => !got.has(c));
console.log("");
for (const r of check.rows) console.log(`  ${r.table_name}.${r.column_name} = ${r.data_type}`);
console.log(missing.length ? `MISSING: ${missing.join(", ")}` : "all xG/CLV columns present");

