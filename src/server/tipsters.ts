/**
 * Tipsters: members who choose to make their bets public. Others see their record (never their stakes), follow them, get a
 * notification when they bet, and copy a bet's picks into their own slip while its matches haven't started.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, listAll, newId, nowIso, op, Q, remove, tableName, transact, update } from "./appwrite.ts";
import { createBooking, takingBets, type BetRow, type FixtureRow, type LegRow } from "./betting.ts";
import { sql } from "./sql.ts";

const shortName = (name: string) => {
  const p = name.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1]![0]}.` : p[0]!;
};
const followId = (follower: string, tipster: string) => `fl${follower}${tipster}`.slice(0, 80);

export async function setTipster(userId: string, on: boolean): Promise<void> {
  await update("users", userId, { tipster: on });
}

export type TipsterRow = { id: string; name: string; bets: number; wins: number; staked: number; returned: number; roi: number; followers: number };

/** Tipsters ranked by return on stakes over the last `days` days (at least 5 settled bets), for the kind of money in use. */
export async function topTipsters(mode: "real" | "demo", days = 30, limit = 30): Promise<TipsterRow[]> {
  const r = await sql<{ user_id: string; name: string; bets: number; wins: number; staked: number; returned: number }>(
    `SELECT b.user_id, u.name, COUNT(*)::int AS bets, COUNT(*) FILTER (WHERE b.status = 'won')::int AS wins,
            SUM(b.stake)::bigint AS staked, SUM(COALESCE(b.payout, 0))::bigint AS returned
     FROM ${tableName("bets")} b JOIN ${tableName("users")} u ON u.id = b.user_id
     WHERE u.tipster = true AND COALESCE(u.disabled, false) = false AND COALESCE(b.wallet, 'demo') = $1 AND b.free_bet_id IS NULL
       AND b.status IN ('won', 'lost', 'cashed') AND b.settled_at > $2
     GROUP BY b.user_id, u.name HAVING COUNT(*) >= 5`,
    [mode, new Date(Date.now() - days * 86_400_000).toISOString()],
  );
  const followers = await sql<{ tipster_id: string; n: number }>(`SELECT tipster_id, COUNT(*)::int AS n FROM ${tableName("follows")} GROUP BY tipster_id`);
  const f = new Map(followers.rows.map((x) => [x.tipster_id, Number(x.n)]));
  return r.rows
    .map((x) => {
      const staked = Number(x.staked);
      const returned = Number(x.returned);
      return { id: x.user_id, name: shortName(x.name), bets: Number(x.bets), wins: Number(x.wins), staked, returned, roi: staked > 0 ? (returned - staked) / staked : 0, followers: f.get(x.user_id) ?? 0 };
    })
    .sort((a, b) => b.roi - a.roi || b.bets - a.bets)
    .slice(0, limit);
}

export type TipsterBet = { id: string; ref: string; odds: number; status: string; createdAt: string; copyable: boolean; legs: { label: string; odds: number; status: string }[] };

/** A tipster's public profile: record and recent bets (no stakes). Null if they aren't a tipster. */
export async function tipsterProfile(tipsterId: string, viewerId: string, mode: "real" | "demo"): Promise<{ name: string; following: boolean; followers: number; bets: TipsterBet[] } | null> {
  const u = await get<{ name: string; tipster: boolean | null; disabled: boolean | null }>("users", tipsterId);
  if (!u?.tipster || u.disabled) return null;
  const bets = (await listAll<BetRow>("bets", [Q.equal("user_id", tipsterId), Q.equal("wallet", mode), Q.notEqual("status", ["edited", "void"]), Q.desc("created_at"), Q.limit(20)])).filter((b) => !b.free_bet_id);
  const legs = bets.length ? await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bets.map((b) => b.$id)), Q.asc("created_at")]) : [];
  const fixtures = await getMany<FixtureRow>("fixtures", legs.filter((l) => l.status === "open").map((l) => l.fixture_id));
  const now = Date.now();
  const [following, followers] = await Promise.all([get("follows", followId(viewerId, tipsterId)), sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("follows")} WHERE tipster_id = $1`, [tipsterId])]);
  return {
    name: shortName(u.name),
    following: Boolean(following),
    followers: Number(followers.rows[0]?.n ?? 0),
    bets: bets.map((b) => {
      const mine = legs.filter((l) => l.bet_id === b.$id);
      const copyable = b.status === "open" && mine.every((l) => l.status === "open" && fixtures.get(l.fixture_id) && takingBets(fixtures.get(l.fixture_id)!, now) && new Date(fixtures.get(l.fixture_id)!.starts_at).getTime() > now);
      return { id: b.$id, ref: b.ref, odds: b.odds, status: b.status, createdAt: b.created_at, copyable, legs: mine.map((l) => ({ label: l.label, odds: l.odds, status: l.status })) };
    }),
  };
}

export async function follow(viewerId: string, tipsterId: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  if (viewerId === tipsterId) return { ok: false, error: "You can't follow yourself." };
  const t = await get<{ tipster: boolean | null }>("users", tipsterId);
  if (!t?.tipster) return { ok: false, error: "That tipster wasn't found." };
  const id = followId(viewerId, tipsterId);
  if (on) {
    try {
      await create("follows", id, { follower_id: viewerId, tipster_id: tipsterId, created_at: nowIso() });
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  } else if (await get("follows", id)) await remove("follows", id);
  return { ok: true };
}

/** Copy a tipster's open bet: a booking code for its picks, to load into the viewer's own slip at today's odds. */
export async function copyBet(viewerId: string, betId: string): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const bet = await get<BetRow>("bets", betId);
  const tipster = bet ? await get<{ tipster: boolean | null }>("users", bet.user_id) : null;
  if (!bet || !tipster?.tipster) return { ok: false, error: "That bet can't be copied." };
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", betId)]);
  // The code is saved under the tipster, so a bet placed from it earns the tipster their share (see placeBetAction).
  const r = await createBooking(bet.user_id, legs.map((l) => l.selection_id), false);
  return r.ok ? r : { ok: false, error: "Some of those matches have started or closed, so the bet can't be copied now." };
}

/** Tell a tipster's followers about a new bet (up to 500 of them). Best effort. */
export async function notifyFollowers(tipsterId: string, ref: string, legs: number, odds: number): Promise<void> {
  const t = await get<{ name: string; tipster: boolean | null }>("users", tipsterId);
  if (!t?.tipster) return;
  const fs = await listAll<{ follower_id: string }>("follows", [Q.equal("tipster_id", tipsterId), Q.limit(500)]);
  if (!fs.length) return;
  const at = nowIso();
  await transact(
    fs.map((f) =>
      op.create("notifications", newId(), {
        user_id: f.follower_id, title: `${shortName(t.name)} placed a new bet`,
        body: `${legs > 1 ? `${legs}-pick accumulator` : "A single"} at odds ${(odds / 100).toFixed(2)} (${ref}). Open Tipsters to copy it before kick-off.`, read_at: null, created_at: at,
      }),
    ),
  ).catch((e) => console.error("[tipsters] notify failed", e));
}
