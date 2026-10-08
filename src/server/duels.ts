/**
 * Challenge a friend (P2P duels): a member backs one result of a real match (home win, draw or away win) and challenges a friend
 * to take "anything else" for the same stake. The friend accepts with the duel's link or code. When the match result is in, the
 * winner takes both stakes less a 5% fee. Nobody accepted by kick-off: the challenger's stake comes back. A void match refunds
 * both. Real money only; every money row has a fixed id (uc/uo stakes, uw winnings, ur/ux refunds), so nothing moves twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes } from "node:crypto";
import { first, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, takingBets, type FixtureRow } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** The house keeps this share of the pot (basis points). */
export const DUEL_FEE_BPS = 500;
/** A duel can be made and accepted until this long before kick-off. */
const CLOSE_MS = 5 * 60_000;
export type DuelPick = "home" | "draw" | "away";
const PICKS: DuelPick[] = ["home", "draw", "away"];

type DuelRow = {
  code: string; creator_id: string; creator_name: string; opponent_id: string | null; opponent_name: string | null; fixture_id: string; pick: string;
  stake: number; message: string | null; status: string; winner_id: string | null; payout: number | null; created_at: string; settled_at: string | null;
};
export type DuelView = {
  id: string; code: string; creatorId: string; creatorName: string; opponentId: string | null; opponentName: string | null; pick: DuelPick; stake: number;
  message: string | null; status: string; winnerId: string | null; payout: number | null; createdAt: string;
  match: { home: string; away: string; league: string; startsAt: string; score: string | null };
  /** What the challenger backs, and what the friend gets. */
  creatorSide: string; opponentSide: string; prize: number;
};
export type DuelResult = { ok: true; code: string; message: string } | { ok: false; error: string };

export const prizeOf = (stake: number) => Math.floor((stake * 2 * (10_000 - DUEL_FEE_BPS)) / 10_000);
const sideText = (pick: DuelPick, f: Pick<FixtureRow, "home" | "away">) => (pick === "home" ? `${f.home} to win` : pick === "away" ? `${f.away} to win` : "A draw");
const otherText = (pick: DuelPick, f: Pick<FixtureRow, "home" | "away">) =>
  pick === "home" ? `${f.away} win or draw` : pick === "away" ? `${f.home} win or draw` : "Either team to win";
const resultOf = (f: FixtureRow): DuelPick | null =>
  f.status !== "settled" || f.home_score == null || f.away_score == null ? null : f.home_score > f.away_score ? "home" : f.home_score < f.away_score ? "away" : "draw";

function toView(d: Row<DuelRow>, f: FixtureRow | undefined): DuelView {
  const fx = f ?? ({ home: "Home", away: "Away", league: "", starts_at: d.created_at } as FixtureRow);
  const pick = d.pick as DuelPick;
  return {
    id: d.$id, code: d.code, creatorId: d.creator_id, creatorName: d.creator_name, opponentId: d.opponent_id, opponentName: d.opponent_name, pick, stake: d.stake,
    message: d.message, status: d.status, winnerId: d.winner_id, payout: d.payout, createdAt: d.created_at,
    match: { home: fx.home, away: fx.away, league: fx.league, startsAt: fx.starts_at, score: f && f.home_score != null ? `${f.home_score}–${f.away_score}` : null },
    creatorSide: sideText(pick, fx), opponentSide: otherText(pick, fx), prize: prizeOf(d.stake),
  };
}

/** Football matches a duel can be made on: open for bets and more than 5 minutes from kick-off. */
export async function duelFixtures(now = Date.now()): Promise<{ id: string; home: string; away: string; league: string; startsAt: string }[]> {
  const rows = await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", new Date(now + CLOSE_MS).toISOString()), Q.asc("starts_at"), Q.limit(80)]);
  return rows.filter((f) => takingBets(f, now)).map((f) => ({ id: f.$id, home: f.home, away: f.away, league: f.league, startsAt: f.starts_at }));
}

const fixtureOpen = (f: FixtureRow | null, now = Date.now()) => !!f && takingBets(f, now) && Date.parse(f.starts_at) - CLOSE_MS > now;

export async function createDuel(
  user: { id: string; name: string }, fixtureId: string, pick: string, stake: number, message: string, limits: BetLimits = DEFAULT_LIMITS,
): Promise<DuelResult> {
  if (!PICKS.includes(pick as DuelPick)) return { ok: false, error: "Pick home win, draw or away win." };
  const f = await get<FixtureRow>("fixtures", fixtureId);
  if (!fixtureOpen(f)) return { ok: false, error: "That match is no longer open for duels. Pick one that starts later." };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  if (prizeOf(stake) > limits.maxPayout) return { ok: false, error: `The prize would be more than the ${naira(limits.maxPayout)} limit. Lower the stake.` };
  const blocked = await rgBetBlock(user.id, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  const open = await list<DuelRow>("duels", [Q.equal("creator_id", user.id), Q.equal("status", "open"), Q.limit(11)]);
  if (open.rows.length >= 10) return { ok: false, error: "You have 10 challenges waiting. Cancel one or wait for a friend to accept." };
  return withLock(`funding:${user.id}`, async (): Promise<DuelResult> => {
    const balance = await betBalance(user.id, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const code = Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
    const at = nowIso();
    await transact([
      op.create("duels", id, {
        code, creator_id: user.id, creator_name: user.name.split(" ")[0]!.slice(0, 30) || "A friend", opponent_id: null, opponent_name: null, fixture_id: fixtureId, pick,
        stake, message: message.trim().slice(0, 140) || null, status: "open", winner_id: null, payout: null, created_at: at, settled_at: null,
      }),
      op.create("ledger_entries", `uc${id}`, { user_id: user.id, wallet: "funding", amount: -stake, kind: "bet_stake", status: "completed", ref: `DUEL-${code}-C`, description: `Duel stake · ${f!.home} v ${f!.away}`.slice(0, 290), provider: "duels", created_at: at }),
    ]);
    return { ok: true, code, message: `Challenge made. Send code ${code} to your friend.` };
  });
}

export async function duelByCode(code: string): Promise<DuelView | null> {
  if (!/^[A-Z2-9]{6}$/.test(code)) return null;
  const d = await first<DuelRow>("duels", [Q.equal("code", code)]);
  if (!d) return null;
  return toView(d, (await get<FixtureRow>("fixtures", d.fixture_id)) ?? undefined);
}

export async function acceptDuel(user: { id: string; name: string }, code: string): Promise<DuelResult> {
  const d0 = /^[A-Z2-9]{6}$/.test(code) ? await first<DuelRow>("duels", [Q.equal("code", code)]) : null;
  if (!d0) return { ok: false, error: "No challenge has that code." };
  if (d0.creator_id === user.id) return { ok: false, error: "You can't accept your own challenge. Send the code to a friend." };
  const blocked = await rgBetBlock(user.id, "real", d0.stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`duel:${d0.$id}`, () =>
    withLock(`funding:${user.id}`, async (): Promise<DuelResult> => {
      const d = (await get<DuelRow>("duels", d0.$id))!;
      if (d.status !== "open") return { ok: false, error: "Someone has already taken this challenge, or it was cancelled." };
      const f = await get<FixtureRow>("fixtures", d.fixture_id);
      if (!fixtureOpen(f)) return { ok: false, error: "This match has started, so the challenge is closed." };
      const balance = await betBalance(user.id, "real");
      if (balance < d.stake) return { ok: false, error: `Accepting needs ${naira(d.stake)}; your wallet has ${naira(balance)}.` };
      const at = nowIso();
      await transact([
        op.update("duels", d.$id, { opponent_id: user.id, opponent_name: user.name.split(" ")[0]!.slice(0, 30) || "A friend", status: "matched" }),
        op.create("ledger_entries", `uo${d.$id}`, { user_id: user.id, wallet: "funding", amount: -d.stake, kind: "bet_stake", status: "completed", ref: `DUEL-${d.code}-O`, description: `Duel stake · ${f!.home} v ${f!.away}`.slice(0, 290), provider: "duels", created_at: at }),
        op.create("notifications", newId(), { user_id: d.creator_id, title: "Challenge accepted!", body: `Your duel on ${f!.home} v ${f!.away} is on. Winner takes ${naira(prizeOf(d.stake))}.`.slice(0, 500), read_at: null, created_at: at }),
      ]);
      return { ok: true, code: d.code, message: `You're in! You win ${naira(prizeOf(d.stake))} if it's ${otherText(d.pick as DuelPick, f!)}.` };
    }),
  );
}

/** The challenger takes back a challenge nobody has accepted. */
export async function cancelDuel(userId: string, code: string): Promise<DuelResult> {
  const d0 = /^[A-Z2-9]{6}$/.test(code) ? await first<DuelRow>("duels", [Q.equal("code", code)]) : null;
  if (!d0 || d0.creator_id !== userId) return { ok: false, error: "That challenge wasn't found." };
  return withLock(`duel:${d0.$id}`, async (): Promise<DuelResult> => {
    const d = (await get<DuelRow>("duels", d0.$id))!;
    if (d.status !== "open") return { ok: false, error: "A friend has already accepted, so it can't be cancelled." };
    await transact(refundOps(d, "cancelled", "Challenge cancelled"));
    return { ok: true, code: d.code, message: `Cancelled. ${naira(d.stake)} is back in your wallet.` };
  });
}

function refundOps(d: Row<DuelRow>, status: string, why: string): Op[] {
  const at = nowIso();
  return [
    op.update("duels", d.$id, { status, payout: 0, settled_at: at }),
    op.create("ledger_entries", `ur${d.$id}`, { user_id: d.creator_id, wallet: "funding", amount: d.stake, kind: "bet_refund", status: "completed", ref: `DUEL-${d.code}-RC`, description: `${why} · duel ${d.code}`, provider: "duels", created_at: at }),
    ...(d.opponent_id
      ? [op.create("ledger_entries", `ux${d.$id}`, { user_id: d.opponent_id, wallet: "funding", amount: d.stake, kind: "bet_refund", status: "completed", ref: `DUEL-${d.code}-RO`, description: `${why} · duel ${d.code}`, provider: "duels", created_at: at })]
      : []),
  ];
}

/**
 * Settle what can be settled: challenges nobody took by kick-off are refunded, matched duels are paid when the result is in, and
 * a void match refunds both. Run by housekeeping, Auto-repair and the duel pages. Returns how many duels it finished.
 */
export async function sweepDuels(now = Date.now()): Promise<number> {
  const live = await listAll<DuelRow>("duels", [Q.equal("status", ["open", "matched"]), Q.limit(500)]);
  if (!live.length) return 0;
  const fixtures = await getMany<FixtureRow>("fixtures", [...new Set(live.map((d) => d.fixture_id))]);
  let done = 0;
  for (const d0 of live) {
    const f = fixtures.get(d0.fixture_id);
    try {
      await withLock(`duel:${d0.$id}`, async () => {
        const d = (await get<DuelRow>("duels", d0.$id))!;
        if (d.status === "open") {
          if (!f || f.status === "void" || !fixtureOpen(f, now)) {
            await transact(refundOps(d, "expired", "Nobody accepted before kick-off"));
            done++;
          }
          return;
        }
        if (d.status !== "matched" || !f) return;
        if (f.status === "void") {
          await transact(refundOps(d, "void", "Match void"));
          done++;
          return;
        }
        const res = resultOf(f);
        if (!res) return;
        const winner = res === d.pick ? d.creator_id : d.opponent_id!;
        const prize = prizeOf(d.stake);
        const at = nowIso();
        await transact([
          op.update("duels", d.$id, { status: "settled", winner_id: winner, payout: prize, settled_at: at }),
          op.create("ledger_entries", `uw${d.$id}`, { user_id: winner, wallet: "funding", amount: prize, kind: "bet_win", status: "completed", ref: `DUEL-${d.code}-W`, description: `Duel won · ${f.home} ${f.home_score}–${f.away_score} ${f.away}`.slice(0, 290), provider: "duels", created_at: at }),
          op.create("notifications", newId(), { user_id: winner, title: "You won your duel!", body: `${f.home} ${f.home_score}–${f.away_score} ${f.away}: ${naira(prize)} is in your wallet.`.slice(0, 500), read_at: null, created_at: at }),
        ]);
        done++;
      });
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return done;
}

export async function myDuels(userId: string, limit = 20): Promise<DuelView[]> {
  const [mine, theirs] = await Promise.all([
    list<DuelRow>("duels", [Q.equal("creator_id", userId), Q.desc("created_at"), Q.limit(limit)]),
    list<DuelRow>("duels", [Q.equal("opponent_id", userId), Q.desc("created_at"), Q.limit(limit)]),
  ]);
  const rows = [...mine.rows, ...theirs.rows].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit);
  const fixtures = await getMany<FixtureRow>("fixtures", [...new Set(rows.map((d) => d.fixture_id))]);
  return rows.map((d) => toView(d, fixtures.get(d.fixture_id)));
}
