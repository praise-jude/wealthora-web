import "server-only";
import { emitAudit, emitNotifications } from "./events";
import { create, newId, nowIso, op, setAuditEmitter, setNotifyEmitter, type Op } from "./appwrite";
import type { SessionUser } from "./auth";
import { roleLabel } from "./rbac";

setAuditEmitter(emitAudit);
setNotifyEmitter(emitNotifications);

type Entry = { actor: Pick<SessionUser, "id" | "name" | "role"> | null; action: string; target?: string; reason?: string; ip?: string | null };

/** "Ebuka Obi" + super_admin → "E. Obi (Super Admin)" */
export function actorLabel(user: Pick<SessionUser, "name" | "role">): string {
  const parts = user.name.trim().split(/\s+/);
  const short = parts.length > 1 ? `${parts[0]![0]}. ${parts[parts.length - 1]}` : parts[0]!;
  return `${short} (${roleLabel[user.role]})`;
}

function data(e: Entry) {
  return {
    actor_id: e.actor?.id ?? null,
    actor_label: e.actor ? actorLabel(e.actor) : "System",
    action: e.action.slice(0, 1000),
    target: e.target ?? null,
    reason: e.reason ?? null,
    ip: e.ip ?? null,
    created_at: nowIso(),
  };
}

/**
 * The audit-log row as a transaction operation, so the record commits atomically with the change it describes.
 * Pass a deterministic `rowId` to double as an idempotency lock (a duplicate makes the whole transaction fail).
 */
export function auditOp(entry: Entry, rowId = newId()): Op {
  return op.create("audit_log", rowId, data(entry));
}

/** Standalone audit entry (for events that change no other data). */
export async function audit(entry: Entry) {
  const row = data(entry);
  await create("audit_log", newId(), row);
  emitAudit(row);
}
