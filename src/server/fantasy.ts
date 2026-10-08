/**
 * Naija Fantasy 5: a daily paid contest on the day's real football. A member picks 5 teams playing today (Lagos time), one of
 * them as captain (points ×2), for a fixed entry fee. Each team scores 3 for a win, 1 for a draw, 1 per goal and 2 for a clean
 * sheet (a void match scores 0). Picks can be changed free until the first chosen match kicks off.
 *
 * When every match in the contest is finished (or two days have passed), the pool (all fees less the house cut) goes to the top
 * three: 50%, 30%, 20%, with tied places sharing their prizes. Fewer than 3 entries: every fee is refunded. Real money only; fixed
 * ledger ids (fy fee, fz prize, fr refund), so nothing is paid twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { get, getMany, isConflict, listAll, newId, nowIso, op, Q, transact, update, withLock, type Op } from "./appwrite.ts";
import { betBalance, takingBets, type FixtureRow } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const FANTASY_FEE = 200 * 100;
export const FANTASY_CUT_BPS = 1_000;
export const FANTASY_SPLIT = [50, 30, 20];
export const FANTASY_PICKS = 5;
const CLOSE_MS = 5 * 60_000;

export type FPick = { fixture: string; side: "home" | "away" };
type EntryRow = {
  user_id: string; name: string; day: string; picks: string; captain: number; fee: number; points: number | null; rank: number | null; payout: number | null;
  status: string; created_at: string; updated_at: string;
};

/** Today's contest day in Lagos (UTC+1). */
export const fantasyDay = (now = Date.now()) => new Date(now + 3_600_000).toISOString().slice(0, 10);
const dayBounds = (day: string) => {
  const start = Date.parse(`${day}T00:00:00+01:00`);
  return { start, end: start + 86_400_000 };
};

/** Matches you can pick today: football, open for bets, kicking off later today (Lagos). */
export async function fantasyFixtures(now = Date.now()): Promise<{ id: string; home: string; away: string; league: string; startsAt: string }[]> {
  const { end } = dayBounds(fantasyDay(now));
  const rows = await listAll<FixtureRow>("fixtures", [
    Q.equal("status", "open"), Q.gt("starts_at", new Date(now + CLOSE_MS).toISOString()), Q.lt("starts_at", new Date(end).toISOString()), Q.asc("starts_at"), Q.limit(150),
  ]);
  return rows.filter((f) => f.sport.toLowerCase() === "football" && takingBets(f, now)).map((f) => ({ id: f.$id, home: f.home, away: f.away, league: f.league, startsAt: f.starts_at }));
}

/** A team's points in a finished match. */
export function teamPoints(f: Pick<FixtureRow, "status" | "home_score" | "away_score">, side: "home" | "away"): number | null {
  if (f.status === "void") return 0;
  if (f.status !== "settled" || f.home_score == null || f.away_score == null) return null;
  const mine = side === "home" ? f.home_score : f.away_score, theirs = side === "home" ? f.away_score : f.home_score;
  return (mine > theirs ? 3 : mine === theirs ? 1 : 0) + mine + (theirs === 0 ? 2 : 0);
}

export type FantasyResult = { ok: true; message: string } | { ok: false; error: string };

/** Enter today's contest, or change picks (free) until the first chosen match kicks off. */
export async function enterFantasy(user: { id: string; name: string }, picks: FPick[], captain: number, now = Date.now()): Promise<FantasyResult> {
  if (!Array.isArray(picks) || picks.length !== FANTASY_PICKS) return { ok: false, error: `Pick exactly ${FANTASY_PICKS} teams.` };
  if (!Number.isInteger(captain) || captain < 0 || captain >= FANTASY_PICKS) return { ok: false, error: "Choose your captain." };
  const open = new Map((await fantasyFixtures(now)).map((f) => [f.id, f]));
  const seen = new Set<string>();
  for (const p of picks) {
    if (!open.has(p.fixture) || (p.side !== "home" && p.side !== "away")) return { ok: false, error: "One of your teams has kicked off or isn't in today's contest. Pick again." };
    if (seen.has(p.fixture)) return { ok: false, error: "Pick each match only once (one team per match)." };
    seen.add(p.fixture);
  }
  const day = fantasyDay(now);
  const id = `fe${user.id}${day.replace(/-/g, "")}`.slice(0, 80);
  const clean = picks.map((p) => ({ fixture: p.fixture, side: p.side }));
  return withLock(`funding:${user.id}`, async (): Promise<FantasyResult> => {
    const at = nowIso();
    const old = await get<EntryRow>("fantasy_entries", id);
    if (old) {
      const fx = await getMany<FixtureRow>("fixtures", (JSON.parse(old.picks) as FPick[]).map((p) => p.fixture));
      if ([...fx.values()].some((f) => Date.parse(f.starts_at) - CLOSE_MS <= now)) return { ok: false, error: "Your first match has kicked off, so your team is locked for today." };
      await update("fantasy_entries", id, { picks: JSON.stringify(clean), captain, updated_at: at });
      return { ok: true, message: "Team updated. Good luck!" };
    }
    const blocked = await rgBetBlock(user.id, "real", FANTASY_FEE, false);
    if (blocked) return { ok: false, error: blocked };
    const balance = await betBalance(user.id, "real");
    if (balance < FANTASY_FEE) return { ok: false, error: `The entry is ${naira(FANTASY_FEE)}; your wallet has ${naira(balance)}.` };
    try {
      await transact([
        op.create("fantasy_entries", id, { user_id: user.id, name: user.name.split(" ")[0]!.slice(0, 30) || "Player", day, picks: JSON.stringify(clean), captain, fee: FANTASY_FEE, points: null, rank: null, payout: null, status: "open", created_at: at, updated_at: at }),
        op.create("ledger_entries", `fy${id}`.slice(0, 80), { user_id: user.id, wallet: "funding", amount: -FANTASY_FEE, kind: "bet_stake", status: "completed", ref: `FAN-${day}-${user.id.slice(0, 8)}`, description: `Naija Fantasy 5 entry · ${day}`, provider: "fantasy", created_at: at }),
      ]);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "You've already entered today. Refresh to see your team." };
      throw e;
    }
    return { ok: true, message: `You're in today's contest! ${naira(FANTASY_FEE)} entry paid.` };
  });
}

export type FantasyRow = { userId: string; name: string; points: number; live: boolean; rank: number | null; payout: number | null; picks: { team: string; match: string; pts: number | null; captain: boolean }[] };

/** The contest table for a day: everyone's points so far (finished matches only), best first. */
export async function fantasyTable(day: string): Promise<{ rows: FantasyRow[]; pool: number; status: string }> {
  const entries = await listAll<EntryRow>("fantasy_entries", [Q.equal("day", day), Q.limit(5000)]);
  const fx = await getMany<FixtureRow>("fixtures", entries.flatMap((e) => (JSON.parse(e.picks) as FPick[]).map((p) => p.fixture)));
  const rows = entries.map((e) => {
    const picks = (JSON.parse(e.picks) as FPick[]).map((p, i) => {
      const f = fx.get(p.fixture);
      const pts = f ? teamPoints(f, p.side) : 0;
      return { team: f ? (p.side === "home" ? f.home : f.away) : "?", match: f ? `${f.home} v ${f.away}${f.home_score != null ? ` ${f.home_score}–${f.away_score}` : ""}` : "", pts: pts === null ? null : pts * (i === e.captain ? 2 : 1), captain: i === e.captain };
    });
    return { userId: e.user_id, name: e.name, points: e.points ?? picks.reduce((s, p) => s + (p.pts ?? 0), 0), live: picks.some((p) => p.pts === null), rank: e.rank, payout: e.payout, picks };
  });
  rows.sort((a, b) => b.points - a.points);
  const fees = entries.reduce((s, e) => s + e.fee, 0);
  const status = entries.length ? (entries.every((e) => e.status !== "open") ? entries[0]!.status : "open") : "open";
  return { rows, pool: Math.floor((fees * (10_000 - FANTASY_CUT_BPS)) / 10_000), status };
}

/** Prizes for ranked scores: places 1–3 get 50/30/20% of the pool; ties share the prizes of the places they cover. */
export function prizes(points: number[], pool: number): number[] {
  const order = points.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p);
  const out = points.map(() => 0);
  let place = 0;
  while (place < order.length && place < FANTASY_SPLIT.length) {
    const tied = order.filter((o) => o.p === order[place]!.p);
    const covered = FANTASY_SPLIT.slice(place, place + tied.length).reduce((s, x) => s + x, 0);
    const each = Math.floor((pool * covered) / 100 / tied.length);
    for (const t of tied) out[t.i] = each;
    place += tied.length;
  }
  return out;
}

/** Settle finished contests (any day before today whose matches are all done, or two days old). Returns entries finished. */
export async function settleFantasy(now = Date.now()): Promise<number> {
  const open = await listAll<EntryRow>("fantasy_entries", [Q.equal("status", "open"), Q.lt("day", fantasyDay(now)), Q.limit(5000)]);
  let done = 0;
  for (const day of new Set(open.map((e) => e.day))) {
    await withLock(`fantasy:${day}`, async () => {
      const entries = await listAll<EntryRow>("fantasy_entries", [Q.equal("day", day), Q.equal("status", "open"), Q.limit(5000)]);
      if (!entries.length) return;
      const fx = await getMany<FixtureRow>("fixtures", entries.flatMap((e) => (JSON.parse(e.picks) as FPick[]).map((p) => p.fixture)));
      const old = now > dayBounds(day).end + 2 * 86_400_000;
      const scores = entries.map((e) => (JSON.parse(e.picks) as FPick[]).map((p, i) => {
        const f = fx.get(p.fixture);
        const pts = f ? teamPoints(f, p.side) : 0;
        return pts === null ? null : pts * (i === e.captain ? 2 : 1);
      }));
      if (!old && scores.some((s) => s.some((p) => p === null))) return; // matches still to finish
      const at = nowIso();
      const all = await listAll<EntryRow>("fantasy_entries", [Q.equal("day", day), Q.limit(5000)]);
      const ops: Op[] = [];
      if (all.length < 3) {
        for (const e of entries) {
          ops.push(
            op.update("fantasy_entries", e.$id, { status: "refunded", payout: e.fee, updated_at: at }),
            op.create("ledger_entries", `fr${e.$id}`.slice(0, 80), { user_id: e.user_id, wallet: "funding", amount: e.fee, kind: "bet_refund", status: "completed", ref: `FAN-${day}-${e.user_id.slice(0, 8)}-R`, description: `Naija Fantasy 5 · ${day}: fewer than 3 entries, fee refunded`, provider: "fantasy", created_at: at }),
          );
        }
      } else {
        const points = entries.map((_, k) => scores[k]!.reduce<number>((s, p) => s + (p ?? 0), 0));
        const pool = Math.floor((all.reduce((s, e) => s + e.fee, 0) * (10_000 - FANTASY_CUT_BPS)) / 10_000);
        const pay = prizes(points, pool);
        const ranked = [...points].sort((a, b) => b - a);
        entries.forEach((e, k) => {
          ops.push(op.update("fantasy_entries", e.$id, { status: "settled", points: points[k], rank: ranked.indexOf(points[k]!) + 1, payout: pay[k], updated_at: at }));
          if (pay[k]! > 0) {
            ops.push(
              op.create("ledger_entries", `fz${e.$id}`.slice(0, 80), { user_id: e.user_id, wallet: "funding", amount: pay[k], kind: "bet_win", status: "completed", ref: `FAN-${day}-${e.user_id.slice(0, 8)}-W`, description: `Naija Fantasy 5 · ${day}: place ${ranked.indexOf(points[k]!) + 1} with ${points[k]} points`, provider: "fantasy", created_at: at }),
              op.create("notifications", newId(), { user_id: e.user_id, title: "Fantasy 5 prize!", body: `You finished ${ranked.indexOf(points[k]!) + 1}${["st", "nd", "rd"][ranked.indexOf(points[k]!)] ?? "th"} on ${day} with ${points[k]} points: ${naira(pay[k]!)} is in your wallet.`, read_at: null, created_at: at }),
            );
          }
        });
      }
      try {
        await transact(ops);
        done += entries.length;
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
    });
  }
  return done;
}

export async function myFantasy(userId: string, day: string): Promise<{ picks: FPick[]; captain: number } | null> {
  const e = await get<EntryRow>("fantasy_entries", `fe${userId}${day.replace(/-/g, "")}`.slice(0, 80));
  return e ? { picks: JSON.parse(e.picks) as FPick[], captain: e.captain } : null;
}
