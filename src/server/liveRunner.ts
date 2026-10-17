import "server-only";
import { after } from "next/server";
import { getSettings } from "./settings";
import { syncLive } from "./live";
import { sendMatchAlerts } from "./matchalerts";

let last = 0;
/** Run a live round after the response is sent (page activity nudges it; the database stamp keeps it to one every 40 seconds). */
export function kickLive() {
  if (Date.now() - last < 15_000) return;
  last = Date.now();
  after(async () => {
    const cfg = await getSettings().catch(() => null);
    await syncLive({ autoLive: Boolean(cfg?.autoLive) }).catch((e) => console.error("[live]", e instanceof Error ? e.message : e));
    // Kick-off and goal alerts to members with a bet on (or following) a match.
    await sendMatchAlerts().catch((e) => console.error("[match alerts]", e instanceof Error ? e.message : e));
  });
}
