import fs from "node:fs";

/** Load .env.local (then .env) for scripts. Real environment variables win. */
for (const f of [".env.local", ".env"]) if (fs.existsSync(f)) process.loadEnvFile(f);
