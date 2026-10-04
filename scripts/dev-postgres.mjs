// A real Postgres server on your own computer, for development and testing (no account, no internet, no limits).
//   node scripts/dev-postgres.mjs            then use:  DATABASE_URL=postgres://postgres:postgres@localhost:5433/wealthora
import fs from "node:fs";
import EmbeddedPostgres from "embedded-postgres";

const dir = ".pgdata";
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "postgres", password: "postgres", port: 5433, persistent: true, initdbFlags: ["--encoding=UTF8", "--locale=C"] });
if (!fs.existsSync(`${dir}/PG_VERSION`)) await pg.initialise();
await pg.start();
try {
  await pg.createDatabase("wealthora");
} catch {
  // already exists
}
console.log("Postgres is running on localhost:5433 (database: wealthora). Press Ctrl+C to stop.");
process.on("SIGINT", async () => {
  await pg.stop();
  process.exit(0);
});
setInterval(() => {}, 1 << 30);
