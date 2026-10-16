import { marginOf, oddsFeed } from "@/server/oddsfeed";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/odds/feed[?margin=6&sport=Basketball&league=NBA]: every match we offer now (live first), each market priced at your
 * margin (0–25 %, default 5). "source" says where the chances come from: model (football), ratings (other sports) or bookmakers.
 */
export async function GET(request: Request) {
  const g = await guard(request, "odds");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const margin = marginOf(u.get("margin"));
  if (margin === null) return json({ error: "margin must be a number from 0 to 25 (percent)." }, 400);
  const fixtures = await oddsFeed({ margin, sport: u.get("sport")?.toLowerCase(), league: u.get("league")?.toLowerCase() });
  return json({ margin, fixtures });
}
