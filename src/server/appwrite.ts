/**
 * Minimal Appwrite TablesDB client (REST, server API key). Plain TypeScript with explicit .ts imports so the
 * same file runs inside Next.js and from the Node scripts in /scripts.
 *
 * Never import this from a client component: it reads APPWRITE_API_KEY, which must stay on the server.
 */
import { createHash, randomBytes } from "node:crypto";

export type Row<T = Record<string, unknown>> = T & { $id: string; $sequence: string; $createdAt: string; $updatedAt: string };
export type Query = Record<string, unknown>;
export type Op = { action: "create" | "update" | "delete"; table: string; rowId: string; data?: Record<string, unknown> };

export class AppwriteError extends Error {
  code: number;
  type: string;
  constructor(message: string, code: number, type: string) {
    super(message);
    this.name = "AppwriteError";
    this.code = code;
    this.type = type;
  }
}
/** A transaction or create hit an existing row / unique value (duplicate or concurrent change). */
export const isConflict = (e: unknown): e is AppwriteError => e instanceof AppwriteError && e.code === 409;

export const DB = () => process.env.APPWRITE_DATABASE_ID || "wealthora";
/** Optional table-name prefix (e.g. "t_") so a test run can use its own tables inside the same database. Empty in production. */
export const PREFIX = () => process.env.APPWRITE_TABLE_PREFIX ?? "";

function config() {
  const endpoint = process.env.APPWRITE_ENDPOINT;
  const project = process.env.APPWRITE_PROJECT_ID;
  const key = process.env.APPWRITE_API_KEY;
  if (!endpoint || !project || !key) throw new Error("Appwrite is not configured. Set APPWRITE_ENDPOINT, APPWRITE_PROJECT_ID and APPWRITE_API_KEY in .env.local.");
  return { endpoint: endpoint.replace(/\/$/, ""), project, key };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Limit simultaneous requests (a page load can fire dozens). Bursts of new TLS connections get dropped on some
// networks, so we cap concurrency, time out each attempt, and retry network failures.
const MAX_CONCURRENT = 6;
const ATTEMPT_TIMEOUT_MS = 12_000;
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export async function call<T = unknown>(method: string, path: string, body?: unknown, attempt = 0): Promise<T> {
  const { endpoint, project, key } = config();
  let res: Response;
  try {
    res = await slot(() =>
      fetch(endpoint + path, {
        method,
        headers: { "X-Appwrite-Project": project, "X-Appwrite-Key": key, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      }),
    );
  } catch (e) {
    // Network error or timeout. Safe to retry reads; writes are made idempotent by deterministic ids / unique indexes.
    if (attempt < 3) {
      await sleep(400 * 2 ** attempt);
      return call<T>(method, path, body, attempt + 1);
    }
    throw e;
  }
  if ((res.status === 429 || res.status >= 502) && attempt < 4) {
    await sleep(Number(res.headers.get("retry-after") ?? 0) * 1000 || 400 * 2 ** attempt);
    return call<T>(method, path, body, attempt + 1);
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = { message: text };
  }
  if (!res.ok) {
    const j = json as { message?: string; type?: string };
    if (j.type === "database_not_found" || j.type === "table_not_found") {
      throw new AppwriteError("The Appwrite database isn't set up yet. Run: npm run db:setup && npm run db:seed", res.status, j.type);
    }
    throw new AppwriteError(j.message ?? `Appwrite error ${res.status}`, res.status, j.type ?? "unknown");
  }
  return json as T;
}

export const newId = () => randomBytes(10).toString("hex");

// ---------- Query builders ----------
const q = (method: string, attribute?: string, values?: unknown[]): Query => ({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });
export const Q = {
  equal: (a: string, v: unknown) => q("equal", a, Array.isArray(v) ? v : [v]),
  notEqual: (a: string, v: unknown) => q("notEqual", a, Array.isArray(v) ? v : [v]),
  gt: (a: string, v: unknown) => q("greaterThan", a, [v]),
  gte: (a: string, v: unknown) => q("greaterThanEqual", a, [v]),
  lt: (a: string, v: unknown) => q("lessThan", a, [v]),
  isNull: (a: string) => q("isNull", a),
  isNotNull: (a: string) => q("isNotNull", a),
  contains: (a: string, v: string) => q("contains", a, [v]),
  asc: (a: string) => q("orderAsc", a),
  desc: (a: string) => q("orderDesc", a),
  limit: (n: number) => q("limit", undefined, [n]),
  offset: (n: number) => q("offset", undefined, [n]),
  select: (attrs: string[]) => q("select", undefined, ["$id", ...attrs]),
  or: (qs: Query[]) => q("or", undefined, qs),
};

const qs = (queries: Query[]) => queries.map((x) => "queries[]=" + encodeURIComponent(JSON.stringify(x))).join("&");
const tbl = (t: string) => `/tablesdb/${DB()}/tables/${PREFIX()}${t}`;

// ---------- Rows ----------
export async function list<T = Record<string, unknown>>(table: string, queries: Query[] = []): Promise<{ rows: Row<T>[]; total: number }> {
  return call(`GET`, `${tbl(table)}/rows?${qs(queries)}`);
}

/** Every matching row (pages of 1000). Fine at moderate scale; add counters/aggregation before millions of rows. */
export async function listAll<T = Record<string, unknown>>(table: string, queries: Query[] = []): Promise<Row<T>[]> {
  const PAGE = 1000;
  const out: Row<T>[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { rows } = await list<T>(table, [...queries, Q.limit(PAGE), Q.offset(offset)]);
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

export async function count(table: string, queries: Query[] = []): Promise<number> {
  return (await list(table, [...queries, Q.limit(1), Q.select([])])).total;
}

export async function first<T = Record<string, unknown>>(table: string, queries: Query[]): Promise<Row<T> | null> {
  const { rows } = await list<T>(table, [...queries, Q.limit(1)]);
  return rows[0] ?? null;
}

export async function get<T = Record<string, unknown>>(table: string, id: string): Promise<Row<T> | null> {
  try {
    return await call<Row<T>>("GET", `${tbl(table)}/rows/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof AppwriteError && e.code === 404 && e.type === "row_not_found") return null;
    throw e;
  }
}

/** Rows by id, in chunks (Appwrite limits values per query). */
export async function getMany<T = Record<string, unknown>>(table: string, ids: string[]): Promise<Map<string, Row<T>>> {
  const unique = [...new Set(ids)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
  const pages = await Promise.all(chunks.map((c) => list<T>(table, [Q.equal("$id", c), Q.limit(100)])));
  return new Map(pages.flatMap((p) => p.rows).map((r) => [r.$id, r]));
}

export const create = <T = Record<string, unknown>>(table: string, id: string, data: Record<string, unknown>) =>
  call<Row<T>>("POST", `${tbl(table)}/rows`, { rowId: id, data });
export const update = <T = Record<string, unknown>>(table: string, id: string, data: Record<string, unknown>) =>
  call<Row<T>>("PATCH", `${tbl(table)}/rows/${encodeURIComponent(id)}`, { data });
export const remove = (table: string, id: string) => call("DELETE", `${tbl(table)}/rows/${encodeURIComponent(id)}`);

export async function bulkCreate(table: string, rows: ({ $id?: string } & Record<string, unknown>)[]): Promise<void> {
  for (let i = 0; i < rows.length; i += 100) await call("POST", `${tbl(table)}/rows`, { rows: rows.slice(i, i + 100) });
}

// ---------- Transactions ----------
/**
 * Apply all operations atomically (all succeed or none do). A duplicate row id or unique value makes the
 * commit fail with a 409, which callers treat as "already done / concurrent change".
 */
/** Set by the web app (audit.ts) so committed audit rows can be mirrored elsewhere. Scripts never set it. */
let auditEmitter: ((data: Record<string, unknown>) => void) | null = null;
export const setAuditEmitter = (fn: (data: Record<string, unknown>) => void) => {
  auditEmitter = fn;
};

export async function transact(ops: Op[]): Promise<void> {
  if (ops.length === 0) return;
  const t = await call<{ $id: string }>("POST", "/tablesdb/transactions", {});
  try {
    for (let i = 0; i < ops.length; i += 100) {
      await call("POST", `/tablesdb/transactions/${t.$id}/operations`, {
        operations: ops.slice(i, i + 100).map((o) => ({ action: o.action, databaseId: DB(), tableId: PREFIX() + o.table, rowId: o.rowId, data: o.data })),
      });
    }
    await call("PATCH", `/tablesdb/transactions/${t.$id}`, { commit: true });
    for (const o of ops) if (o.table === "audit_log" && o.action === "create") auditEmitter?.(o.data ?? {});
  } catch (e) {
    await call("PATCH", `/tablesdb/transactions/${t.$id}`, { rollback: true }).catch(() => {});
    throw e;
  }
}

export const op = {
  create: (table: string, rowId: string, data: Record<string, unknown>): Op => ({ action: "create", table, rowId, data }),
  update: (table: string, rowId: string, data: Record<string, unknown>): Op => ({ action: "update", table, rowId, data }),
  delete: (table: string, rowId: string): Op => ({ action: "delete", table, rowId }),
};

// ---------- Locks ----------
// Serialise read-check-write sequences (e.g. "enough balance?") for one key.
// Two layers: an in-process queue (cheap, avoids contention inside one server instance) and an Appwrite row lock
// (unique row id = the lock), so it also holds across many serverless instances (e.g. Vercel).
const queues = new Map<string, Promise<unknown>>();
const LOCK_TTL_MS = 20_000;
const LOCK_WAIT_MS = 12_000;

const lockId = (key: string) => "lk" + createHash("sha256").update(key).digest("hex").slice(0, 30);

/** Acquire the Appwrite lock row. Resolves to a release function; throws if it can't be had in time. */
export async function acquireLock(key: string, waitMs = LOCK_WAIT_MS): Promise<() => Promise<void>> {
  const id = lockId(key);
  const owner = randomBytes(10).toString("hex");
  const deadline = Date.now() + waitMs;
  for (let attempt = 0; ; attempt++) {
    try {
      await create("locks", id, { owner, expires_at: new Date(Date.now() + LOCK_TTL_MS).toISOString() });
      return async () => {
        // Only delete our own lock (it may have expired and been re-taken by someone else).
        const row = await get<{ owner: string }>("locks", id).catch(() => null);
        if (row?.owner === owner) await remove("locks", id).catch(() => {});
      };
    } catch (e) {
      if (!isConflict(e)) throw e;
      // Someone holds it. If it has expired (crashed holder), clear it and try again right away.
      const row = await get<{ expires_at: string }>("locks", id).catch(() => null);
      if (row && new Date(row.expires_at).getTime() < Date.now()) {
        await remove("locks", id).catch(() => {});
        continue;
      }
      if (Date.now() > deadline) throw new Error(`Timed out waiting for lock ${key}`);
      await sleep(Math.min(400, 60 + attempt * 40));
    }
  }
}

export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const release = await acquireLock(key);
    try {
      return await fn();
    } finally {
      await release();
    }
  });
  queues.set(key, next);
  try {
    return await next;
  } finally {
    if (queues.get(key) === next) queues.delete(key);
  }
}

const memo = new Map<string, { at: number; v: Promise<unknown> }>();
/** Cache a read for `ms` milliseconds (shared across requests in this server process). */
export function ttl<T>(key: string, ms: number, fn: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.v as Promise<T>;
  const v = fn();
  memo.set(key, { at: Date.now(), v });
  v.catch(() => memo.delete(key));
  return v;
}

export function forget(key: string) {
  memo.delete(key);
}

export const nowIso = () => new Date().toISOString();
