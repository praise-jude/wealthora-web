import "server-only";
import { after } from "next/server";
import { auditOp } from "./audit";
import type { AuditFn } from "./betting";
import { feedEnabled, syncFeed } from "./feed";
import { freeFeedEnabled, syncFreeFeed } from "./freefeed";

/** Changes the feed makes are audit-logged as the system. */
export const feedAudit: AuditFn = (action, target) => auditOp({ actor: null, action: `Data feed: ${action}`, target });

let lastKick = 0;
/**
 * Called by pages people already have open (the pulse check): starts a sync in the background after the response, at most once a
 * minute per server. syncFeed itself decides whether one is due, so this costs nothing most of the time.
 */
export function kickFeed(): void {
  if ((!feedEnabled() && !freeFeedEnabled()) || Date.now() - lastKick < 60_000) return;
  lastKick = Date.now();
  const run = async () => {
    // The paid feed (API-Football) and the free feed (The Odds API + football-data.org) can both run; each decides if it is due.
    if (feedEnabled()) await syncFeed({ audit: feedAudit }).catch((e) => console.error("[feed] sync failed:", e instanceof Error ? e.message : e));
    if (freeFeedEnabled()) await syncFreeFeed({ audit: feedAudit }).catch((e) => console.error("[free feed] sync failed:", e instanceof Error ? e.message : e));
  };
  try {
    after(run);
  } catch {
    void run();
  }
}
