import { accumulator, arbitrage, convertOdds, kelly, margin, system, toDecimal } from "@/lib/betmath";
import { guard, json, preflight } from "../../_lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/**
 * Bet Maths API: POST /api/v1/betmath/{op} with a JSON body (GET with ?odds= also works for convert).
 *   convert   {"odds": "6/4"}                                  → decimal, fractional, American, implied chance
 *   acca      {"odds": [1.5, 2.1, 1.8], "stake": 1000, "boostPct": 10}
 *   margin    {"odds": [2.1, 3.4, 3.6]}                        → overround, fair odds and chances
 *   kelly     {"probability": 0.55, "odds": 2.0, "bankroll": 50000, "fraction": 0.5}
 *   system    {"odds": [1.5, 2, 2.2, 1.8], "size": 2, "stakePerLine": 100, "winners": [1, 3, 4]}
 *   arbitrage {"odds": [2.1, 2.05], "totalStake": 10000}
 */
async function run(request: Request, op: string, body: Record<string, unknown>) {
  const g = await guard(request, "betmath");
  if (!g.ok) return g.res;
  const out =
    op === "convert" ? (() => { const d = toDecimal(String(body.odds ?? "")); return "error" in d ? d : convertOdds(d.decimal); })()
    : op === "acca" ? accumulator(body.odds as unknown[], body.stake, body.boostPct)
    : op === "margin" ? margin(body.odds as unknown[])
    : op === "kelly" ? kelly(body.probability, body.odds, body.bankroll, body.fraction)
    : op === "system" ? system(body.odds as unknown[], body.size, body.stakePerLine, body.winners as unknown[] | undefined)
    : op === "arbitrage" ? arbitrage(body.odds as unknown[], body.totalStake)
    : { error: "Unknown operation. Use convert, acca, margin, kelly, system or arbitrage." };
  return json(out, "error" in out ? 400 : 200);
}

export async function POST(request: Request, { params }: { params: Promise<{ op: string }> }) {
  return run(request, (await params).op, ((await request.json().catch(() => ({}))) ?? {}) as Record<string, unknown>);
}
export async function GET(request: Request, { params }: { params: Promise<{ op: string }> }) {
  const u = new URL(request.url).searchParams;
  return run(request, (await params).op, { odds: u.get("odds") ?? "" });
}
