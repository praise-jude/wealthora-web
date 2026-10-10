/**
 * My Predictions: a member keeps their own picks on a match (free, no money, no betting) and sees honestly how they did.
 *
 * A member picks outcomes they agree with — the ones the model showed them — until kick-off, then the picks are settled from the
 * final score. Nothing here moves money and nothing here is a bet: it is a personal record, and the streak and hit rate shown are
 * just a count of what actually happened. One row per member per match, so a pick can be changed any time before kick-off.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, list, listAll, nowIso, Q, update, withLock } from "./appwrite.ts";
import { resolveOutcome } from "../lib/betting.ts";

export type UserPick = { market: string; outcome: string; label: string; chance: number };
export type PickStatus = "pending" | "won" | "lost" | "void";

type PickRow = {
  user_id: string; fixture_id: string; match: string; league: string; starts_at: string; picks: string;
  result: string; right: number | null; total: number | null; score: string | null; created_at: string; updated_at: string; settled_at: string | null;
};

export type PickView = {
  id: string; fixtureId: string; match: string; league: string; startsAt: string; picks: UserPick[];
  status: PickStatus; right: number | null; total: number | null; score: string | null;
};

const MAX_PICKS = 6;
const rowId = (userId: string, fixtureId: string) => `pk${userId}${fixtureId}`.slice(0, 80);

const parse = (s: string): UserPick[] => {
  try {
    const v = JSON.parse(s) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is UserPick => typeof x === "object" && x !== null && typeof (x as UserPick).market === "string" && typeof (x as UserPick).outcome === "string")
      .slice(0, MAX_PICKS)
      .map((x) => ({ market: x.market, outcome: x.outcome, label: String(x.label ?? x.outcome), chance: Number(x.chance) || 0 }));
  } catch {
    return [];
  }
};

const view = (r: { $id: string } & PickRow): PickView => ({
  id: r.$id, fixtureId: r.fixture_id, match: r.match, league: r.league, startsAt: r.starts_at, picks: parse(r.picks),
  status: (r.result as PickStatus) ?? "pending", right: r.right, total: r.total, score: r.score,
});

/**
 * Save (or change) a member's picks for a match, any time until kick-off. `picks` are the outcomes they chose; the chance on each
 * is recorded when they save it, so the record shows what the model said at the time rather than after the fact.
 */
export async function savePicks(
  userId: string,
  fixture: { id: string; home: string; away: string; league: string; startsAt: string },
  picks: UserPick[],
  kickoffPassed: () => boolean,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const clean = picks.slice(0, MAX_PICKS).filter((p) => p.market && p.outcome);
  if (!clean.length) return { ok: false, error: "Pick at least one outcome." };
  if (new Set(clean.map((p) => `${p.market}:${p.outcome}`)).size !== clean.length) return { ok: false, error: "You picked the same outcome twice." };
  if (kickoffPassed()) return { ok: false, error: "This match has kicked off, so the picks are locked." };
  const id = rowId(userId, fixture.id);
  const row = {
    user_id: userId, fixture_id: fixture.id, match: `${fixture.home} vs ${fixture.away}`.slice(0, 200), league: fixture.league, starts_at: fixture.startsAt,
    picks: JSON.stringify(clean), result: "pending", right: null, total: clean.length, score: null, updated_at: nowIso(),
  };
  return withLock(`picks:${id}`, async () => {
    if (await get("user_picks", id)) await update("user_picks", id, row);
    else await create("user_picks", id, { ...row, created_at: nowIso(), settled_at: null });
    return { ok: true as const, id };
  });
}

/** Remove a member's picks for a match (allowed until kick-off). */
export async function clearPicks(userId: string, fixtureId: string): Promise<void> {
  const id = rowId(userId, fixtureId);
  await update("user_picks", id, { picks: "[]", total: 0, result: "void", updated_at: nowIso() }).catch(() => {});
}

/** A member's picks, soonest kick-off first; `status` filters (all by default). */
export async function myPicks(userId: string, status?: PickStatus, limit = 100): Promise<PickView[]> {
  const rows = status
    ? await listAll<PickRow>("user_picks", [Q.equal("user_id", userId), Q.equal("result", status), Q.desc("starts_at"), Q.limit(limit)])
    : await listAll<PickRow>("user_picks", [Q.equal("user_id", userId), Q.desc("starts_at"), Q.limit(limit)]);
  return rows.map(view).filter((p) => p.picks.length > 0);
}

/** The member's pick for one match, if they made one. */
export async function pickFor(userId: string, fixtureId: string): Promise<PickView | null> {
  const r = await get<PickRow>("user_picks", rowId(userId, fixtureId)).catch(() => null);
  return r ? view(r) : null;
}

export type PickStreak = { current: number; best: number; won: number; lost: number; pending: number; right: number; total: number };

/**
 * The member's record: how many picks were right, and the current and best run of matches where every pick on that match won.
 * A match counts towards the streak only once it is settled, so a pending match never breaks a run.
 */
export async function pickStreak(userId: string): Promise<PickStreak> {
  const rows = await listAll<PickRow>("user_picks", [Q.equal("user_id", userId), Q.notEqual("result", "pending"), Q.limit(1000)]);
  let won = 0, lost = 0, right = 0, total = 0;
  for (const r of rows) {
    if (r.result === "won") won++;
    else if (r.result === "lost") lost++;
    right += r.right ?? 0;
    total += r.total ?? 0;
  }
  // Settled matches, oldest first, so the current run is the tail.
  const settled = rows.filter((r) => r.result === "won" || r.result === "lost").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  let current = 0, best = 0;
  for (const r of settled) {
    current = r.result === "won" ? current + 1 : 0;
    best = Math.max(best, current);
  }
  const pending = (await listAll<PickRow>("user_picks", [Q.equal("user_id", userId), Q.equal("result", "pending"), Q.limit(1000)])).filter((r) => parse(r.picks).length > 0).length;
  return { current, best, won, lost, pending, right, total };
}

/**
 * Settle every pending pick whose match has a result: a match's picks are all right when every one of them wins. Matches that are
 * void (cancelled) are marked void and left out of the record. Returns how many were settled.
 */
export async function settlePicks(now = Date.now()): Promise<number> {
  const open = await listAll<PickRow>("user_picks", [Q.equal("result", "pending"), Q.lt("starts_at", new Date(now).toISOString()), Q.limit(500)]);
  if (!open.length) return 0;
  // The results come from the sportsbook, so we never settle on anything but a real score.
  const ids = [...new Set(open.map((p) => p.fixture_id))];
  const fx = await list<{ $id: string; status: string; home_score: number | null; away_score: number | null }>("fixtures", [Q.equal("$id", ids), Q.limit(ids.length)])
    .then((r) => r.rows)
    .catch(() => []);
  const byId = new Map(fx.map((f) => [f.$id, f]));
  let n = 0;
  for (const p of open) {
    const picks = parse(p.picks);
    if (!picks.length) { await update("user_picks", p.$id, { result: "void", updated_at: nowIso() }); continue; }
    const f = byId.get(p.fixture_id);
    // Give a match three days to produce a result before calling it void.
    if (!f || f.status === "void" || (f.status !== "settled" && now - Date.parse(p.starts_at) > 3 * 86_400_000)) {
      await update("user_picks", p.$id, { result: "void", right: null, total: picks.length, score: null, settled_at: nowIso(), updated_at: nowIso() });
      n++;
      continue;
    }
    if (f.status !== "settled" || f.home_score == null || f.away_score == null) continue;
    let right = 0, voided = 0;
    for (const k of picks) {
      const outcome = resolveOutcome(k.market, k.outcome, f.home_score, f.away_score);
      if (outcome === "won") right++;
      else if (outcome === "void") voided++;
    }
    // If any pick was voided, the whole slip is void rather than a loss the member could not avoid.
    const result: PickStatus = voided ? "void" : right === picks.length ? "won" : "lost";
    await update("user_picks", p.$id, { result, right, total: picks.length, score: `${f.home_score}–${f.away_score}`, settled_at: nowIso(), updated_at: nowIso() });
    n++;
  }
  return n;
}
