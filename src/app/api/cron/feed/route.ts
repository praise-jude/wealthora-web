import { createHash, timingSafeEqual } from "node:crypto";
import { feedAudit } from "@/server/feedRunner";
import { syncFeed } from "@/server/feed";
import { freeFeedEnabled, syncFreeFeed } from "@/server/freefeed";
import { runHousekeeping } from "@/server/weekly";
import { autoRepairNow } from "@/server/autorepairRunner";

/** Compare secrets without leaking how much matched through timing. */
const sameSecret = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Run a data-feed sync on a schedule. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`; any other scheduler
 * (for example cron-job.org every 5 minutes) can send the same header. Without CRON_SECRET set, this route is off.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "Not allowed" }, { status: 401 });
  const r = await syncFeed({ audit: feedAudit });
  const free = freeFeedEnabled() ? await syncFreeFeed({ audit: feedAudit }).catch((e) => ({ ran: false, summary: String(e) })) : null;
  // Settle the timed games and pay weekly prizes on the same schedule.
  const housekeeping = await runHousekeeping();
  // And a full auto-repair pass, so the site keeps itself tidy even on days nobody visits.
  const repair = await autoRepairNow().then((x) => ({ fixed: x.fixed, warnings: x.warnings, errors: x.errors })).catch(() => null);
  return Response.json({ ...r, free, housekeeping, repair }, { headers: { "Cache-Control": "no-store" } });
}
