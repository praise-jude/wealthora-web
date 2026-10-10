/**
 * Postgres driver. Production uses a normal pooled connection (Neon: use the "pooled" connection string).
 * For development and tests, `node scripts/dev-postgres.mjs` starts a real Postgres on your own computer.
 * Plain TypeScript with explicit .ts imports so the same file runs inside Next.js and from the scripts in /scripts.
 *
 * Never import this from a client component.
 */
export type SqlResult<T = Record<string, unknown>> = { rows: T[]; rowCount: number };
export type SqlRunner = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<SqlResult<T>>;
export type Driver = {
  query: SqlRunner;
  /** Run several statements in one transaction. The callback gets a runner bound to that transaction. */
  tx: <R>(fn: (q: SqlRunner) => Promise<R>) => Promise<R>;
};

const g = globalThis as unknown as { __wlDriver?: Promise<Driver> };

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add your Postgres (Neon) connection string to .env.local and to the Vercel environment variables.");
  return url;
}

async function makePg(url: string): Promise<Driver> {
  const pg = (await import("pg")).default;
  // Numbers: money and counts are bigint columns, return them as JS numbers. Dates: return ISO strings like the rest of the app expects.
  pg.types.setTypeParser(20, (v: string) => Number(v));
  pg.types.setTypeParser(1184, (v: string) => new Date(v).toISOString());
  pg.types.setTypeParser(1114, (v: string) => new Date(v + "Z").toISOString());
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DB_POOL_SIZE) > 0 ? Number(process.env.DB_POOL_SIZE) : 4, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", () => {});
  const run = (c: { query: (t: string, p?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }> }): SqlRunner =>
    (async (text: string, params?: unknown[]) => {
      const r = await c.query(text, params);
      return { rows: r.rows as never[], rowCount: r.rowCount ?? 0 };
    }) as SqlRunner;
  return {
    query: run(pool),
    tx: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(run(client));
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

export function getDriver(): Promise<Driver> {
  g.__wlDriver ??= (() => {
    const url = databaseUrl();
    return makePg(url);
  })();
  return g.__wlDriver;
}

/** Run one statement. */
export async function sql<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<SqlResult<T>> {
  return (await getDriver()).query<T>(text, params);
}
