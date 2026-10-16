import { marginOf, priceMatch } from "@/server/oddsfeed";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * GET /api/v1/odds/price?sport=football&league=PL&home=Arsenal&away=Chelsea[&margin=6]: prices for any pairing.
 * Football: full markets from our model (league code PL, PD, SA, BL1, FL1, ELC, DED, PPL). Basketball, ice hockey,
 * American football, tennis: the winner from our ratings (league as we list it: NBA, NHL, NFL, EuroLeague, an ATP/WTA event).
 */
export async function GET(request: Request) {
  const g = await guard(request, "odds");
  if (!g.ok) return g.res;
  const u = new URL(request.url).searchParams;
  const margin = marginOf(u.get("margin"));
  if (margin === null) return json({ error: "margin must be a number from 0 to 25 (percent)." }, 400);
  const sport = (u.get("sport") ?? "football").toLowerCase().trim(), league = (u.get("league") ?? "").trim(), home = (u.get("home") ?? "").trim().slice(0, 80), away = (u.get("away") ?? "").trim().slice(0, 80);
  if (!league || !home || !away) return json({ error: "Send league, home and away." }, 400);
  const r = await priceMatch({ sport, league, home, away, margin });
  return r.ok ? json(r.data) : json({ error: r.error }, r.status);
}
