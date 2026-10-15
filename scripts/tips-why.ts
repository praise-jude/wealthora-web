/**
 * Read-only diagnostic: why today's AI Tips are missing. Lists today's football fixtures with prices and, for each, how many tip
 * options survive the 55–85% band and the model-agreement filter. Writes nothing.
 *   node scripts/tips-why.ts
 */
import "./load-env.ts";
import { listAll, Q } from "../src/server/appwrite.ts";
import { tipOptions, tipsDay } from "../src/server/aitips.ts";
import { modelGoals } from "../src/server/engine.ts";

type F = { $id: string; sport: string; league: string; home: string; away: string; starts_at: string; status: string };
type S = { fixture_id: string; market: string; outcome: string; odds: number; status: string };
const day = tipsDay();
const end = Date.parse(`${day}T00:00:00+01:00`) + 86_400_000;
const fx = (await listAll<F>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date().toISOString()), Q.lt("starts_at", new Date(end).toISOString()), Q.limit(400)])).filter((f) => f.sport.toLowerCase() === "football");
console.log(`Day ${day}: ${fx.length} open football fixtures still to start today`);
const sels = fx.length ? await listAll<S>("selections", [Q.equal("fixture_id", fx.map((f) => f.$id)), Q.limit(20_000)]) : [];
let withPrices = 0, market = 0, agreed = 0;
for (const f of fx) {
  const p: Record<string, number> = {};
  for (const s of sels) if (s.fixture_id === f.$id && s.status === "open") p[`${s.market}:${s.outcome}`] = s.odds;
  if (!p["1x2:home"]) continue;
  withPrices++;
  const a = tipOptions(p, f.home, f.away, null, 0).length;
  const m = await modelGoals(f.league, f.home, f.away).catch(() => null);
  const b = tipOptions(p, f.home, f.away, m, 0).length;
  if (a) market++;
  if (b) agreed++;
  console.log(`  ${f.league} · ${f.home} v ${f.away} · options: market ${a}, after model check ${b}${m ? "" : " (no model)"}`);
}
console.log(`With 1X2 prices: ${withPrices} · have a tip (market only): ${market} · have a tip after model check: ${agreed}`);
process.exit(0);
