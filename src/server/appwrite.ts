/**
 * Data layer. The file keeps its old name (the app imports it in ~55 places) but it now talks to Postgres (Neon in production).
 * The API is deliberately unchanged: Q query builders, list / get / create / update / transact, row-level locks, short caches.
 *
 * Row ids are text, every table also has a running `seq` number (shown as $sequence), and rows come back with
 * $id, $sequence, $createdAt and $updatedAt like before. Money stays in whole minor units (bigint -> JS number).
 *
 * Plain TypeScript with explicit .ts imports so the same file runs inside Next.js and from the Node scripts in /scripts.
 * Never import this from a client component: it reads DATABASE_URL, which must stay on the server.
 */
import { createHash, randomBytes } from "node:crypto";
import { getDriver, sql, type SqlResult, type SqlRunner } from "./sql.ts";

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
/** A create hit an existing row / unique value (duplicate or concurrent change). */
export const isConflict = (e: unknown): e is AppwriteError => e instanceof AppwriteError && e.code === 409;
export const newId = () => randomBytes(10).toString("hex");

/** Kept so existing callers keep working. */
export const DB = () => "wealthora";
/** Optional table-name prefix (e.g. "t_") so a test run can use its own tables in the same database. Empty in production. */
export const PREFIX = () => process.env.TABLE_PREFIX ?? process.env.APPWRITE_TABLE_PREFIX ?? "";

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

// ---------- SQL building ----------
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ident = (name: string) => {
  if (!IDENT.test(name)) throw new AppwriteError(`Bad name: ${name}`, 400, "bad_name");
  return `"${name}"`;
};
const SYSTEM: Record<string, string> = { $id: "id", $sequence: "seq", $createdAt: "_created_at", $updatedAt: "_updated_at" };
const col = (attr: string) => ident(SYSTEM[attr] ?? attr);
export const tableName = (t: string) => ident(PREFIX() + t);
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

type Built = { where: string; order: string; limit: number; offset: number; select: string; params: unknown[] };

function build(queries: Query[]): Built {
  const params: unknown[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const cond = (x: Query): string => {
    const method = String(x.method);
    if (method === "or") return "(" + (x.values as Query[]).map(cond).join(" OR ") + ")";
    const c = col(String(x.attribute));
    const vals = (x.values ?? []) as unknown[];
    switch (method) {
      case "equal":
        return vals.length === 1 ? `${c} = ${p(vals[0])}` : `${c} = ANY(${p(vals)})`;
      case "notEqual":
        return vals.length === 1 ? `${c} <> ${p(vals[0])}` : `${c} <> ALL(${p(vals)})`;
      case "greaterThan":
        return `${c} > ${p(vals[0])}`;
      case "greaterThanEqual":
        return `${c} >= ${p(vals[0])}`;
      case "lessThan":
        return `${c} < ${p(vals[0])}`;
      case "isNull":
        return `${c} IS NULL`;
      case "isNotNull":
        return `${c} IS NOT NULL`;
      case "contains":
        return `${c} ILIKE ${p("%" + likeEscape(String(vals[0])) + "%")}`;
      default:
        throw new AppwriteError(`Unsupported query: ${method}`, 400, "bad_query");
    }
  };
  const conds: string[] = [];
  const orders: string[] = [];
  let limit = 25;
  let offset = 0;
  let selected: string[] | null = null;
  for (const x of queries) {
    switch (String(x.method)) {
      case "orderAsc":
        orders.push(`${col(String(x.attribute))} ASC`);
        break;
      case "orderDesc":
        orders.push(`${col(String(x.attribute))} DESC`);
        break;
      case "limit":
        limit = Number((x.values as unknown[])[0]);
        break;
      case "offset":
        offset = Number((x.values as unknown[])[0]);
        break;
      case "select":
        selected = (x.values as string[]).filter((a) => a !== "$id");
        break;
      default:
        conds.push(cond(x));
    }
  }
  const tie = orders.length && orders[orders.length - 1]!.endsWith("DESC") ? "seq DESC" : "seq ASC";
  const base = ["id", "seq", "_created_at", "_updated_at"];
  return {
    where: conds.length ? "WHERE " + conds.join(" AND ") : "",
    order: "ORDER BY " + [...orders, tie].join(", "),
    limit,
    offset,
    select: selected ? [...base, ...selected.map(col)].map((c) => (c.startsWith('"') ? c : ident(c))).join(", ") : "*",
    params,
  };
}

function toRow<T>(r: Record<string, unknown>): Row<T> {
  const { id, seq, _created_at, _updated_at, __total, ...rest } = r;
  void __total;
  return { ...rest, $id: id, $sequence: String(seq), $createdAt: _created_at, $updatedAt: _updated_at } as unknown as Row<T>;
}

function mapError(e: unknown): never {
  if (e instanceof AppwriteError) throw e;
  const err = e as { code?: string; message?: string; detail?: string };
  if (err.code === "23505") throw new AppwriteError("A row with that id or unique value already exists.", 409, "row_already_exists");
  if (err.code === "42P01") throw new AppwriteError("The database isn't set up yet. Run: npm run db:setup && npm run db:seed", 404, "table_not_found");
  if (err.code === "23502") throw new AppwriteError(`A required value is missing: ${err.message}`, 400, "document_invalid_structure");
  if (err.code === "22001") throw new AppwriteError(`A value is too long: ${err.message}`, 400, "document_invalid_structure");
  throw e;
}

const TRANSIENT = new Set(["ECONNRESET", "ETIMEDOUT", "EPIPE", "57P01", "08006", "08003", "08001"]);
async function run<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<SqlResult<T>> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await sql<T>(text, params);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (attempt < 2 && code && TRANSIENT.has(code)) {
        await sleep(300 * (attempt + 1));
        continue;
      }
      return mapError(e);
    }
  }
}

// ---------- Rows ----------
export async function list<T = Record<string, unknown>>(table: string, queries: Query[] = []): Promise<{ rows: Row<T>[]; total: number }> {
  const b = build(queries);
  const t = tableName(table);
  const r = await run(`SELECT ${b.select}, COUNT(*) OVER() AS __total FROM ${t} ${b.where} ${b.order} LIMIT ${Math.max(0, b.limit)} OFFSET ${Math.max(0, b.offset)}`, b.params);
  let total = r.rows.length ? Number((r.rows[0] as { __total: number }).__total) : 0;
  if (!r.rows.length && b.offset > 0) total = Number((await run<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} ${b.where}`, b.params)).rows[0]?.n ?? 0);
  return { rows: r.rows.map((x) => toRow<T>(x as Record<string, unknown>)), total };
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
  const b = build(queries);
  return Number((await run<{ n: number }>(`SELECT COUNT(*) AS n FROM ${tableName(table)} ${b.where}`, b.params)).rows[0]?.n ?? 0);
}

export async function first<T = Record<string, unknown>>(table: string, queries: Query[]): Promise<Row<T> | null> {
  const { rows } = await list<T>(table, [...queries, Q.limit(1)]);
  return rows[0] ?? null;
}

export async function get<T = Record<string, unknown>>(table: string, id: string): Promise<Row<T> | null> {
  const r = await run(`SELECT * FROM ${tableName(table)} WHERE id = $1`, [id]);
  return r.rows[0] ? toRow<T>(r.rows[0] as Record<string, unknown>) : null;
}

/** Rows by id, in chunks. */
export async function getMany<T = Record<string, unknown>>(table: string, ids: string[]): Promise<Map<string, Row<T>>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const r = await run(`SELECT * FROM ${tableName(table)} WHERE id = ANY($1)`, [unique]);
  return new Map(r.rows.map((x) => toRow<T>(x as Record<string, unknown>)).map((x) => [x.$id, x]));
}

// ---------- Writes ----------
const clean = (data: Record<string, unknown>) => Object.entries(data).filter(([k, v]) => v !== undefined && k !== "$id" && !k.startsWith("$"));

function insertStmt(table: string, id: string, data: Record<string, unknown>, startAt = 1) {
  const entries = clean(data);
  const cols = ["id", ...entries.map(([k]) => k)].map(ident).join(", ");
  const ph = ["id", ...entries].map((_, i) => `$${startAt + i}`).join(", ");
  return { text: `INSERT INTO ${tableName(table)} (${cols}) VALUES (${ph}) RETURNING *`, params: [id, ...entries.map(([, v]) => v)] };
}
function updateStmt(table: string, id: string, data: Record<string, unknown>) {
  const entries = clean(data);
  const sets = [...entries.map(([k], i) => `${ident(k)} = $${i + 1}`), "_updated_at = now()"].join(", ");
  return { text: `UPDATE ${tableName(table)} SET ${sets} WHERE id = $${entries.length + 1} RETURNING *`, params: [...entries.map(([, v]) => v), id] };
}
const notFound = (table: string, id: string) => new AppwriteError(`Row ${id} not found in ${table}`, 404, "row_not_found");

export async function create<T = Record<string, unknown>>(table: string, id: string, data: Record<string, unknown>): Promise<Row<T>> {
  const s = insertStmt(table, id, data);
  return toRow<T>((await run(s.text, s.params)).rows[0] as Record<string, unknown>);
}
export async function update<T = Record<string, unknown>>(table: string, id: string, data: Record<string, unknown>): Promise<Row<T>> {
  const s = updateStmt(table, id, data);
  const r = await run(s.text, s.params);
  if (!r.rows[0]) throw notFound(table, id);
  return toRow<T>(r.rows[0] as Record<string, unknown>);
}
export async function remove(table: string, id: string): Promise<void> {
  await run(`DELETE FROM ${tableName(table)} WHERE id = $1`, [id]);
}

/** Insert many rows (each may carry its own `$id`). All or nothing. */
export async function bulkCreate(table: string, rows: ({ $id?: string } & Record<string, unknown>)[]): Promise<void> {
  if (!rows.length) return;
  const driver = await getDriver();
  try {
    await driver.tx(async (tx) => {
      // Group rows with identical column sets into multi-row inserts (fast, and stays under the parameter limit).
      const groups = new Map<string, { cols: string[]; rows: { id: string; vals: unknown[] }[] }>();
      for (const r of rows) {
        const entries = clean(r);
        const cols = entries.map(([k]) => k);
        const key = cols.join("|");
        const g = groups.get(key) ?? { cols, rows: [] };
        g.rows.push({ id: r.$id ?? newId(), vals: entries.map(([, v]) => v) });
        groups.set(key, g);
      }
      for (const g of groups.values()) {
        const per = g.cols.length + 1;
        const batch = Math.max(1, Math.floor(30000 / per));
        for (let i = 0; i < g.rows.length; i += batch) {
          const part = g.rows.slice(i, i + batch);
          const params: unknown[] = [];
          const values = part.map((r) => {
            const base = params.length;
            params.push(r.id, ...r.vals);
            return "(" + Array.from({ length: per }, (_, k) => `$${base + k + 1}`).join(", ") + ")";
          });
          await tx(`INSERT INTO ${tableName(table)} (${["id", ...g.cols].map(ident).join(", ")}) VALUES ${values.join(", ")}`, params);
        }
      }
    });
  } catch (e) {
    mapError(e);
  }
}

// ---------- Transactions ----------
/** Set by the web app (audit.ts) so committed audit rows can be mirrored elsewhere. Scripts never set it. */
let auditEmitter: ((data: Record<string, unknown>) => void) | null = null;
export const setAuditEmitter = (fn: (data: Record<string, unknown>) => void) => {
  auditEmitter = fn;
};

/** Set by the web app (audit.ts) so new in-app notifications can also go out as push, email or SMS alerts. Scripts never set it. */
let notifyEmitter: ((rows: Record<string, unknown>[]) => void) | null = null;
export const setNotifyEmitter = (fn: (rows: Record<string, unknown>[]) => void) => {
  notifyEmitter = fn;
};

/**
 * Apply all operations atomically (all succeed or none do). A duplicate row id or unique value makes the whole thing fail
 * with a 409, which callers treat as "already done / concurrent change".
 */
export async function transact(ops: Op[]): Promise<void> {
  if (ops.length === 0) return;
  const driver = await getDriver();
  try {
    await driver.tx(async (tx: SqlRunner) => {
      for (const o of ops) {
        if (o.action === "create") {
          const s = insertStmt(o.table, o.rowId, o.data ?? {});
          await tx(s.text, s.params);
        } else if (o.action === "update") {
          const s = updateStmt(o.table, o.rowId, o.data ?? {});
          const r = await tx(s.text, s.params);
          if (!r.rows.length) throw notFound(o.table, o.rowId);
        } else {
          await tx(`DELETE FROM ${tableName(o.table)} WHERE id = $1`, [o.rowId]);
        }
      }
    });
  } catch (e) {
    mapError(e);
  }
  for (const o of ops) if (o.table === "audit_log" && o.action === "create") auditEmitter?.(o.data ?? {});
  if (notifyEmitter) {
    const notes = ops.filter((o) => o.table === "notifications" && o.action === "create").map((o) => o.data ?? {});
    if (notes.length) notifyEmitter(notes);
  }
}

export const op = {
  create: (table: string, rowId: string, data: Record<string, unknown>): Op => ({ action: "create", table, rowId, data }),
  update: (table: string, rowId: string, data: Record<string, unknown>): Op => ({ action: "update", table, rowId, data }),
  delete: (table: string, rowId: string): Op => ({ action: "delete", table, rowId }),
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Locks ----------
// Serialise read-check-write sequences (e.g. "enough balance?") for one key.
// Two layers: an in-process queue (cheap, avoids contention inside one server instance) and a database row lock
// (unique row id = the lock), so it also holds across many serverless instances (e.g. Vercel).
const queues = new Map<string, Promise<unknown>>();
const envMs = (name: string, fallback: number) => (Number(process.env[name]) > 0 ? Number(process.env[name]) : fallback);
const LOCK_TTL_MS = envMs("LOCK_TTL_MS", 20_000);
const LOCK_WAIT_MS = envMs("LOCK_WAIT_MS", 12_000);

const lockId = (key: string) => "lk" + createHash("sha256").update(key).digest("hex").slice(0, 30);

/** Acquire the lock row. Resolves to a release function; throws if it can't be had in time. */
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

/** Quick "is the database reachable?" check for the health page. */
export async function ping(): Promise<void> {
  await run("SELECT 1");
}
