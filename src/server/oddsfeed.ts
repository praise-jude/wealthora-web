import "server-only";
/**
 * Odds Feed API (product "odds"): our prices at the BUYER's margin.
 *  - feed: every match we offer now. Each market's prices are turned back into chances (the margin taken out, so they add up to
 *    100%), then priced again with the buyer's margin.
 *  - price: any pairing in a covered league, straight from our model (football) or ratings (basketball, hockey, NFL, tennis).
 */
import { listAll, Q } from "./appwrite";
import { listOpenFixtures, type FixtureRow } from "./betting";
import { MODEL_LEAGUES, modelGoals } from "./engine";
import { eloTables } from "./eloratings";
import { fullMarkets } from "@/lib/ratings";
import { ownFootballPrices } from "@/lib/ownodds";
import { ELO_SPORTS, eloChance, eloPrices } from "@/lib/elo";
import { parseMarket } from "@/lib/betting";

const MAX = 100_000;
/** A buyer's margin from the query: 0 to 25 %, 5 when not given. */
export function marginOf(v: string | null): number | null {
  if (v === null || v === "") return 5;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= 25 ? n : null;
}

/** Our open prices for one match ("market:outcome" → odds x100) re-priced at `margin`. Correct score (partial) is left out. */
export function reprice(prices: Record<string, number>, margin: number): Record<string, number> {
  const byMarket = new Map<string, [string, number][]>();
  for (const [k, odds] of Object.entries(prices)) {
    const [market = "", outcome = ""] = k.split(":");
    if (parseMarket(market)?.family === "cs" || odds <= 100) continue;
    (byMarket.get(market) ?? byMarket.set(market, []).get(market)!).push([outcome, odds]);
  }
  const out: Record<string, number> = {};
  const m = 1 + margin / 100;
  for (const [market, list] of byMarket) {
    // Double chance outcomes overlap (each result is in two of them), so their chances add up to 2, not 1.
    const target = parseMarket(market)?.family === "dc" ? 2 : 1;
    const inv = list.map(([, o]) => 100 / o);
    const sum = inv.reduce((a, b) => a + b, 0);
    list.forEach(([outcome], i) => {
      const p = (inv[i]! / sum) * target;
      out[`${market}:${outcome}`] = Math.max(101, Math.min(MAX, Math.floor(100 / (p * m))));
    });
  }
  return out;
}

const decimal = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v / 100]));

export async function oddsFeed(opts: { sport?: string; league?: string; margin: number }) {
  let rows = await listOpenFixtures();
  if (opts.sport) rows = rows.filter((f) => f.sport.toLowerCase() === opts.sport);
  if (opts.league) rows = rows.filter((f) => f.league.toLowerCase().includes(opts.league!));
  const own = new Set(
    rows.length ? (await listAll<FixtureRow>("fixtures", [Q.equal("$id", rows.map((f) => f.id)), Q.equal("created_by", "own-odds"), Q.select([])])).map((f) => f.$id) : [],
  );
  return rows.map((f) => {
    const open: Record<string, number> = {};
    for (const [k, p] of Object.entries(f.prices)) if (p.status === "open") open[k] = p.odds;
    return {
      id: f.id, sport: f.sport, league: f.league, home: f.home, away: f.away, kickoff: f.startsAt, live: f.live,
      source: own.has(f.id) ? (f.sport === "Football" ? "model" : "ratings") : "bookmakers",
      odds: decimal(reprice(open, opts.margin)),
    };
  });
}

/** Price any pairing. Football: a league code (PL, PD, SA, BL1, FL1, ELC, DED, PPL) or name. Other sports: the league as we list it. */
export async function priceMatch(q: { sport: string; league: string; home: string; away: string; margin: number }): Promise<{ ok: true; data: unknown } | { ok: false; status: number; error: string }> {
  if (q.sport === "football") {
    const lg = MODEL_LEAGUES.find((l) => l.fd.toLowerCase() === q.league.toLowerCase() || l.name.toLowerCase() === q.league.toLowerCase());
    if (!lg) return { ok: false, status: 400, error: `Unknown league. Use one of: ${MODEL_LEAGUES.map((l) => `${l.fd} (${l.name})`).join(", ")}.` };
    const g = await modelGoals(lg.name, q.home, q.away).catch(() => null);
    if (!g) return { ok: false, status: 404, error: "One of those teams isn't in our ratings for that league (check the names)." };
    const fm = fullMarkets(g);
    return {
      ok: true,
      data: { sport: "Football", league: lg.name, home: q.home, away: q.away, margin: q.margin, expectedGoals: { home: +g.lh.toFixed(2), away: +g.la.toFixed(2) }, chances: { home: +fm.result.home.toFixed(4), draw: +fm.result.draw.toFixed(4), away: +fm.result.away.toFixed(4) }, odds: decimal(ownFootballPrices(g, q.margin)) },
    };
  }
  const sport = Object.keys(ELO_SPORTS).find((s) => s.toLowerCase() === q.sport);
  if (!sport) return { ok: false, status: 400, error: `Unknown sport. Use football, ${Object.keys(ELO_SPORTS).map((s) => s.toLowerCase()).join(", ")}.` };
  const p = eloChance(await eloTables(), sport, q.league, q.home, q.away);
  if (p === null) return { ok: false, status: 404, error: "Not enough results yet for one of those sides in that league (each needs 10+ on our site). Check the names, or try again later in the season." };
  const odds = eloPrices(p, q.margin);
  if (!odds["ml:home"]) return { ok: false, status: 422, error: "One side is too big a favourite to price safely." };
  return { ok: true, data: { sport, league: q.league, home: q.home, away: q.away, margin: q.margin, chances: { home: +p.toFixed(4), away: +(1 - p).toFixed(4) }, odds: decimal(odds) } };
}
