import "server-only";
/**
 * Bet Slip Checker API (product "slipcheck"): grade picks from results, automatically.
 * A pick names its match by our fixture id, or by team names (plus an optional date), and its outcome as "market:outcome"
 * ("1x2:home", "ou25:over") or a short form (1, X, 2, 1X, 12, X2, GG, NG, over2.5, under1.5, home, away).
 * Status comes from our settled results: won / lost / void, or pending while the match isn't finished.
 */
import { get, getMany, listAll, Q } from "./appwrite";
import type { FixtureRow, SelectionRow } from "./betting";
import { sameTeam } from "./freefeed";
import { outcomesOf, parseMarket, pickLabel, resolveOutcome, type LegResult } from "@/lib/betting";

export const MAX_PICKS = 50;
export type SlipPick = { fixture?: string; home?: string; away?: string; date?: string; pick?: string };
type Graded = { input: SlipPick; status: LegResult | "pending" | "unknown"; match?: string; kickoff?: string; score?: string | null; pick?: string; error?: string };

/** "1" → 1x2:home, "over2.5" → ou25:over, "GG" → btts:yes; full "market:outcome" keys are kept. */
export function parsePick(raw: string, sport: string): string | null {
  const p = raw.trim().toLowerCase().replace(/\s+/g, "");
  if (/^[a-z0-9]+:[a-z0-9-]+$/.test(p)) return p;
  const two = sport !== "Football";
  const short: Record<string, string> = {
    "1": two ? "ml:home" : "1x2:home", x: "1x2:draw", draw: "1x2:draw", "2": two ? "ml:away" : "1x2:away", home: two ? "ml:home" : "1x2:home", away: two ? "ml:away" : "1x2:away",
    "1x": "dc:1x", "12": "dc:12", x2: "dc:x2", gg: "btts:yes", btts: "btts:yes", ng: "btts:no", "btts-no": "btts:no",
  };
  if (short[p]) return short[p]!;
  const ou = /^(over|under|o|u)(\d+(?:\.5)?)$/.exec(p);
  if (ou) return `ou${Math.round(Number(ou[2]) * 10)}:${ou[1]!.startsWith("o") ? "over" : "under"}`;
  return null;
}

export async function checkSlip(input: { picks?: SlipPick[]; code?: string }): Promise<{ ok: true; status: string; picks: Graded[] } | { ok: false; error: string }> {
  let picks = input.picks ?? [];
  if (input.code) {
    const b = await get<{ picks: string }>("bookings", input.code.trim().toUpperCase().slice(0, 12));
    if (!b) return { ok: false, error: "That booking code wasn't found." };
    const sels = await getMany<SelectionRow>("selections", (JSON.parse(b.picks) as string[]).slice(0, MAX_PICKS));
    picks = [...sels.values()].map((s) => ({ fixture: s.fixture_id, pick: `${s.market}:${s.outcome}` }));
  }
  if (!Array.isArray(picks) || !picks.length) return { ok: false, error: "Send picks (a list) or a booking code." };
  if (picks.length > MAX_PICKS) return { ok: false, error: `At most ${MAX_PICKS} picks per call.` };

  const byId = await getMany<FixtureRow>("fixtures", picks.map((p) => p.fixture).filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x)));
  // Matches named by teams: look in the window around their date (or the last 14 days and next 7 when no date is given).
  const pool = new Map<string, FixtureRow[]>();
  const around = async (date?: string) => {
    const key = date ?? "";
    if (!pool.has(key)) {
      const t = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T12:00:00Z`) : null;
      const from = t ? t - 1.5 * 86_400_000 : Date.now() - 14 * 86_400_000, to = t ? t + 1.5 * 86_400_000 : Date.now() + 7 * 86_400_000;
      pool.set(key, await listAll<FixtureRow>("fixtures", [Q.gt("starts_at", new Date(from).toISOString()), Q.lt("starts_at", new Date(to).toISOString()), Q.limit(3000)]));
    }
    return pool.get(key)!;
  };

  const out: Graded[] = [];
  const selsFor = new Map<string, SelectionRow[]>();
  for (const p of picks) {
    let f: (FixtureRow & { $id: string }) | undefined = p.fixture ? (byId.get(p.fixture) as (FixtureRow & { $id: string }) | undefined) : undefined;
    if (!f && p.home && p.away) {
      // Fuzzy name match (so "Man Utd" finds "Manchester United FC"), but an exact name always wins.
      const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
      const cands = (await around(p.date))
        .map((x) => ({ x, s: Math.min(sameTeam(String(p.home), x.home), sameTeam(String(p.away), x.away)) + (same(String(p.home), x.home) && same(String(p.away), x.away) ? 1 : 0) }))
        .filter((c) => c.s >= 0.5)
        .sort((a, b) => b.s - a.s);
      f = cands[0]?.x as (FixtureRow & { $id: string }) | undefined;
    }
    if (!f) {
      out.push({ input: p, status: "unknown", error: "Match not found. Send our fixture id, or home and away team names (and the date, YYYY-MM-DD)." });
      continue;
    }
    const key = typeof p.pick === "string" ? parsePick(p.pick, f.sport) : null;
    const [market = "", outcome = ""] = key?.split(":") ?? [];
    if (!key || !parseMarket(market) || !outcomesOf(market, f.sport).some((o) => o.key === outcome)) {
      out.push({ input: p, status: "unknown", match: `${f.home} v ${f.away}`, error: "Pick not understood. Use 1, X, 2, 1X, 12, X2, GG, NG, over2.5, under2.5, or market:outcome (e.g. 1x2:home)." });
      continue;
    }
    const base = { input: p, match: `${f.home} v ${f.away}`, kickoff: f.starts_at, pick: pickLabel(market, outcome, f.home, f.away, f.sport) };
    if (f.status === "void") {
      out.push({ ...base, status: "void", score: null });
      continue;
    }
    if (f.status !== "settled" || f.home_score == null || f.away_score == null) {
      out.push({ ...base, status: "pending", score: f.live_home != null && f.live_away != null ? `${f.live_home}–${f.live_away} (live)` : null });
      continue;
    }
    if (!selsFor.has(f.$id)) selsFor.set(f.$id, await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id), Q.limit(500)]));
    const sel = selsFor.get(f.$id)!.find((s) => s.market === market && s.outcome === outcome);
    const ht = f.ht_home != null && f.ht_away != null ? { home: f.ht_home, away: f.ht_away } : null;
    const status = sel && ["won", "lost", "void"].includes(sel.status) ? (sel.status as LegResult) : resolveOutcome(market, outcome, f.home_score, f.away_score, ht);
    out.push({ ...base, status, score: `${f.home_score}–${f.away_score}` });
  }
  const st = out.map((g) => g.status);
  const status = st.includes("lost") ? "lost" : st.includes("unknown") ? "incomplete" : st.includes("pending") ? "pending" : st.every((s) => s === "void") ? "void" : "won";
  return { ok: true, status, picks: out };
}
