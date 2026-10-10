/**
 * Tipster Battle: a free weekly tipping contest (no money staked). Members post up to PICKS_PER_DAY picks a day on real football
 * matches before kick-off: match result, over/under 2.5 goals or both teams to score, at the price shown. A winning pick scores
 * (odds − 1) × 10 points, a losing one −10, a void one 0, so bold picks that come in are worth more than safe ones. Weeks run
 * Monday to Sunday (Lagos). The week's top tipster (at least MIN_PICKS graded picks, and at least 3 players) wins the airtime
 * prize set in Admin → Settings (0 = no prize), given once (fixed id). One pick per member per match.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, list, listAll, nowIso, Q, update } from "./appwrite.ts";
import { grantAirtime } from "./airtime.ts";
import { isDemoFixture, takingBets, type FixtureRow, type SelectionRow } from "./betting.ts";
import { pickLabel, resolveOutcome } from "../lib/betting.ts";
import { weekKey, weekStart } from "../lib/vip.ts";

export const PICKS_PER_DAY = 3;
export const MIN_PICKS = 5;
const MARKETS: [string, string][] = [["1x2", "home"], ["1x2", "draw"], ["1x2", "away"], ["ou25", "over"], ["ou25", "under"], ["btts", "yes"], ["btts", "no"]];
const CLOSE_MS = 5 * 60_000;

type PickRow = {
  user_id: string; name: string; week: string; fixture_id: string; match: string; starts_at: string; market: string; outcome: string; label: string; odds: number;
  result: string; points: number | null; created_at: string; settled_at: string | null;
};
export type BattlePick = { id: string; fixtureId: string; match: string; startsAt: string; label: string; odds: number; result: string; points: number | null; createdAt: string };
export type BattleMatch = { id: string; home: string; away: string; league: string; startsAt: string; prices: { market: string; outcome: string; label: string; odds: number }[] };

const shortName = (full: string) => {
  const [a, b] = full.trim().split(/\s+/);
  return `${a ?? "Tipster"}${b ? ` ${b[0]!.toUpperCase()}.` : ""}`;
};
export const battleWeek = (now = Date.now()) => weekKey(weekStart(now));
export const pointsFor = (result: string, odds: number) => (result === "won" ? Math.round((odds - 100) / 10) : result === "lost" ? -10 : 0);

/** Matches open for picks (next 48 hours) with the prices that can be picked. */
export async function battleMatches(now = Date.now()): Promise<BattleMatch[]> {
  const rows = (await listAll<FixtureRow>("fixtures", [
    Q.equal("status", "open"), Q.gt("starts_at", new Date(now + CLOSE_MS).toISOString()), Q.lt("starts_at", new Date(now + 2 * 86_400_000).toISOString()), Q.asc("starts_at"), Q.limit(200),
  ])).filter((f) => f.sport.toLowerCase() === "football" && !isDemoFixture(f) && f.league !== "Engine Check" && takingBets(f, now));
  if (!rows.length) return [];
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", rows.map((f) => f.$id)), Q.limit(20_000)]);
  return rows
    .map((f) => ({
      id: f.$id, home: f.home, away: f.away, league: f.league, startsAt: f.starts_at,
      prices: MARKETS.flatMap(([market, outcome]) => {
        const s = sels.find((x) => x.fixture_id === f.$id && x.market === market && x.outcome === outcome && x.status === "open");
        return s ? [{ market, outcome, label: pickLabel(market, outcome, f.home, f.away), odds: s.odds }] : [];
      }),
    }))
    .filter((m) => m.prices.length > 0);
}

export type BattleResult = { ok: true; message: string } | { ok: false; error: string };

export async function makePick(user: { id: string; name: string }, fixtureId: string, market: string, outcome: string, odds: number, now = Date.now()): Promise<BattleResult> {
  if (!MARKETS.some(([m, o]) => m === market && o === outcome)) return { ok: false, error: "Pick one of the outcomes shown." };
  const f = await get<FixtureRow>("fixtures", fixtureId);
  if (!f || !takingBets(f, now) || Date.parse(f.starts_at) - CLOSE_MS <= now || isDemoFixture(f)) return { ok: false, error: "That match has started or closed." };
  const sel = (await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId), Q.equal("market", market), Q.equal("outcome", outcome), Q.limit(1)]))[0];
  if (!sel || sel.status !== "open") return { ok: false, error: "That price isn't available." };
  if (sel.odds !== odds) return { ok: false, error: "The price changed. Refresh and try again." };
  const dayStart = new Date(Date.parse(`${new Date(now + 3_600_000).toISOString().slice(0, 10)}T00:00:00+01:00`)).toISOString();
  const today = await listAll<PickRow>("battle_picks", [Q.equal("user_id", user.id), Q.gte("created_at", dayStart), Q.limit(10)]);
  if (today.length >= PICKS_PER_DAY) return { ok: false, error: `You've made your ${PICKS_PER_DAY} picks today. Come back tomorrow.` };
  try {
    await create("battle_picks", `bp${user.id}${fixtureId}`.slice(0, 80), {
      user_id: user.id, name: shortName(user.name), week: battleWeek(now), fixture_id: fixtureId, match: `${f.home} v ${f.away}`, starts_at: f.starts_at, market, outcome,
      label: pickLabel(market, outcome, f.home, f.away), odds: sel.odds, result: "pending", points: null, created_at: nowIso(), settled_at: null,
    });
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "You already have a pick on this match." };
    throw e;
  }
  return { ok: true, message: `Pick saved: ${pickLabel(market, outcome, f.home, f.away)} @ ${(sel.odds / 100).toFixed(2)}. Worth ${pointsFor("won", sel.odds)} points if it wins.` };
}

/** Grade picks whose match has a result. */
export async function gradeBattle(now = Date.now()): Promise<number> {
  const open = await listAll<PickRow>("battle_picks", [Q.equal("result", "pending"), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(2000)]);
  if (!open.length) return 0;
  const fx = await getMany<FixtureRow>("fixtures", open.map((p) => p.fixture_id));
  let n = 0;
  for (const p of open) {
    const f = fx.get(p.fixture_id);
    let result: string | null = null;
    if (!f || f.status === "void") result = "void";
    else if (f.status === "settled" && f.home_score != null && f.away_score != null) {
      const r = resolveOutcome(p.market, p.outcome, f.home_score, f.away_score);
      result = r === "won" || r === "lost" ? r : "void";
    } else if (now - Date.parse(p.starts_at) > 3 * 86_400_000) result = "void";
    if (!result) continue;
    await update("battle_picks", p.$id, { result, points: pointsFor(result, p.odds), settled_at: nowIso() });
    n++;
  }
  return n;
}

export type BattleRow = { userId: string; name: string; points: number; picks: number; won: number; pending: number };

export async function battleTable(week: string): Promise<BattleRow[]> {
  const rows = await listAll<PickRow>("battle_picks", [Q.equal("week", week), Q.limit(20_000)]);
  const by = new Map<string, BattleRow>();
  for (const p of rows) {
    const b = by.get(p.user_id) ?? { userId: p.user_id, name: p.name, points: 0, picks: 0, won: 0, pending: 0 };
    if (p.result === "pending") b.pending++;
    else {
      b.picks++;
      b.points += p.points ?? 0;
      if (p.result === "won") b.won++;
    }
    by.set(p.user_id, b);
  }
  return [...by.values()].sort((a, b) => b.points - a.points || b.won - a.won || a.picks - b.picks);
}

export async function myBattlePicks(userId: string): Promise<BattlePick[]> {
  const { rows } = await list<PickRow>("battle_picks", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(20)]);
  return rows.map((p) => ({ id: p.$id, fixtureId: p.fixture_id, match: p.match, startsAt: p.starts_at, label: p.label, odds: p.odds, result: p.result, points: p.points, createdAt: p.created_at }));
}

/** After a week ends: give the airtime prize to its top tipster (once). Returns 1 if a prize was given. */
export async function payBattlePrize(prizeNaira: number, now = Date.now()): Promise<number> {
  if (prizeNaira <= 0) return 0;
  const last = weekKey(weekStart(now) - 7 * 86_400_000);
  const table = await battleTable(last);
  if (table.length < 3 || table.some((r) => r.pending > 0 && r.picks + r.pending >= MIN_PICKS && now - weekStart(now) < 2 * 86_400_000)) return 0;
  const top = table.find((r) => r.picks >= MIN_PICKS);
  if (!top || top.points <= 0) return 0;
  return (await grantAirtime(`arB${last.replace(/-/g, "")}`, top.userId, Math.round(prizeNaira * 100), `Tipster Battle champion, week of ${last} (${top.points} points)`)) ? 1 : 0;
}
