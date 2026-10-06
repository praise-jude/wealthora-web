import "server-only";
import { after } from "next/server";
import { auditOp } from "./audit";
import type { AuditFn } from "./betting";
import { feedEnabled, syncFeed } from "./feed";

/** Changes the feed makes are audit-logged as the system. */
export const feedAudit: AuditFn = (action, target) => auditOp({ actor: null, action: `Data feed: ${action}`, target });

let lastKick = 0;
/**
 * Called by pages people already have open (the pulse check): starts a sync in the background after the response, at most once a
 * minute per server. syncFeed itself decides whether one is due, so this costs nothing most of the time.
 */
export function kickFeed(): void {
  if (!feedEnabled() || Date.now() - lastKick < 60_000) return;
  lastKick = Date.now();
  const run = () => syncFeed({ audit: feedAudit }).then(() => undefined, (e) => console.error("[feed] sync failed:", e instanceof Error ? e.message : e));
  try {
    after(run);
  } catch {
    void run();
  }
}
