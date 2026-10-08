/**
 * Rocket, the crash game. Rounds run one after another: an 8-second betting window, then the multiplier climbs from 1.00x until
 * the round's crash point. A member cashes out before the crash to win stake × multiplier, or loses the stake. Real money only
 * (Funding wallet), and only while Real-money betting and Real-money virtual games are both on.
 *
 * The server owns the clock and the crash point: a crash point comes from crypto randomness when the round is made and is never
 * sent to browsers before the crash. Cash-outs are priced from the server's time. Each payment has a fixed row id, so nothing is
 * paid twice; a bet's settle and cash-out run under the same lock.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes, randomInt } from "node:crypto";
import { create, get, getMany, isConflict, list, listAll, nowIso, op, Q, tableName, transact, withLock, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { BET_WINDOW_MS, crashFrom, formatX, MAX_CRASH, MIN_AUTO, msToReach, multiplierAt, PAUSE_MS } from "../lib/crash.ts";

type RoundRow = { n: number; starts_at: string; crash: number; ends_at: string; created_at: string };
type BetRow = { user_id: string; round: number; stake: number; auto: number | null; status: string; cashout: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const ms = (iso: string) => new Date(iso).getTime();

export type CrashState = {
  serverNow: number;
  round: { n: number; startsAt: number; phase: "betting" | "flying" | "crashed"; crash: number | null; endsAt: number | null };
  history: number[];
  myBet: { id: string; ref: string; stake: number; auto: number | null; status: string; cashout: number | null; payout: number | null } | null;
  /** Everyone's bets on this round (first name and initial only), biggest first: the live room. */
  players: { name: string; stake: number; cashout: number | null; status: string; me: boolean }[];
  totals: { count: number; staked: number };
};

const shortName = (name: string | undefined) => {
  const parts = (name ?? "Player").trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!;
};

export type CrashResult = { ok: true; message: string } | { ok: false; error: string };

export type CrashBetView = { ref: string; round: number; stake: number; status: string; cashout: number | null; payout: number | null; crash: number | null; createdAt: string };

/** One crash game: its tables, ids and names. Rocket and Jet run separately, each with its own rounds. */
export type CrashGame = { key: string; name: string; rounds: string; bets: string; roundPrefix: string; ref: string; ledger: string; betId: (n: number, userId: string) => string };
export const ROCKET: CrashGame = { key: "rocket", name: "Rocket", rounds: "crash_rounds", bets: "crash_bets", roundPrefix: "cr", ref: "RKT", ledger: "k", betId: (n, u) => `kb${n}_${u}`.slice(0, 80) };
export const DANFO: CrashGame = { key: "danfo", name: "Danfo Rush", rounds: "danfo_rounds", bets: "danfo_bets", roundPrefix: "dr", ref: "DNF", ledger: "d", betId: (n, u) => `db${n}_${u}`.slice(0, 80) };
export const JET: CrashGame = { key: "jet", name: "Jet", rounds: "jet_rounds", bets: "jet_bets", roundPrefix: "jr", ref: "JET", ledger: "j", betId: (n, u) => `jb${n}_${u}`.slice(0, 80) };

/** The engine for one crash game. */
export function crashEngine(G: CrashGame) {
  /** A new round's take-off time: the betting window after the last crash (plus a pause), or from now if the game sat idle. */
  async function makeRound(prev: Row<RoundRow> | null, now: number): Promise<Row<RoundRow>> {
    const n = prev ? prev.n + 1 : 1;
    const startsAt = Math.max(prev ? ms(prev.ends_at) + PAUSE_MS + BET_WINDOW_MS : 0, now + BET_WINDOW_MS - 1_000);
    const crash = crashFrom(randomInt(0, 2 ** 48 - 1) / 2 ** 48);
    const row = { n, starts_at: new Date(startsAt).toISOString(), crash, ends_at: new Date(startsAt + msToReach(crash)).toISOString(), created_at: nowIso() };
    try {
      return await create<RoundRow>(G.rounds, `${G.roundPrefix}${n}`, row);
    } catch (e) {
      if (!isConflict(e)) throw e;
      return (await get<RoundRow>(G.rounds, `${G.roundPrefix}${n}`))!;
    }
  }

  /** The round now: taking bets, flying, or (for a moment) just crashed. Makes the next round when the last one has crashed. */
  async function liveRound(now = Date.now()): Promise<Row<RoundRow>> {
    const latest = (await list<RoundRow>(G.rounds, [Q.desc("n"), Q.limit(1)])).rows[0] ?? null;
    if (latest && now < ms(latest.ends_at) + PAUSE_MS) return latest;
    return withLock(`${G.key}:next`, async () => {
      const again = (await list<RoundRow>(G.rounds, [Q.desc("n"), Q.limit(1)])).rows[0] ?? null;
      if (again && now < ms(again.ends_at) + PAUSE_MS) return again;
      return makeRound(again, now);
    });
  }



  /** What a member's screen needs. The crash point is shown only once the round has crashed. */
  async function crashState(userId: string, limits: BetLimits = DEFAULT_LIMITS, now = Date.now()): Promise<CrashState> {
    await settleEnded(now, limits);
    const r = await liveRound(now);
    const crashed = now >= ms(r.ends_at);
    if (!crashed && now >= ms(r.starts_at)) await autoCashOut(r, userId, limits, now);
    const [hist, bet, room] = await Promise.all([
      list<RoundRow>(G.rounds, [Q.lt("ends_at", new Date(now).toISOString()), Q.desc("n"), Q.limit(16)]),
      get<BetRow>(G.bets, G.betId(r.n, userId)),
      list<BetRow>(G.bets, [Q.equal("round", r.n), Q.desc("stake"), Q.limit(30)]),
    ]);
    const names = await getMany<{ name: string }>("users", room.rows.map((b) => b.user_id));
    // While the rocket flies, an auto cash-out already passed shows as cashed out, even before it is paid.
    const flyingX = !crashed && now >= ms(r.starts_at) ? multiplierAt(now - ms(r.starts_at)) : 0;
    return {
      serverNow: now,
      round: { n: r.n, startsAt: ms(r.starts_at), phase: crashed ? "crashed" : now < ms(r.starts_at) ? "betting" : "flying", crash: crashed ? r.crash : null, endsAt: crashed ? ms(r.ends_at) : null },
      history: hist.rows.map((h) => h.crash),
      myBet: bet ? { id: bet.$id, ref: bet.ref, stake: bet.stake, auto: bet.auto, status: bet.status, cashout: bet.cashout, payout: bet.payout } : null,
      players: room.rows.map((b) => {
        const autoHit = b.status === "open" && b.auto && ((flyingX && flyingX >= b.auto) || (crashed && b.auto < r.crash));
        return {
          name: shortName(names.get(b.user_id)?.name), stake: b.stake, me: b.user_id === userId,
          // Other players' auto targets stay private until they are reached.
          cashout: autoHit ? b.auto : b.status === "won" ? b.cashout : null,
          status: autoHit ? "won" : b.status === "open" && crashed ? "lost" : b.status,
        };
      }),
      totals: { count: Number(room.total ?? room.rows.length), staked: room.rows.reduce((s2, b) => s2 + b.stake, 0) },
    };
  }


  /** Place a bet on the round taking bets now. `auto` (x100) cashes out by itself when the rocket reaches it. */
  async function placeCrashBet(userId: string, stake: number, auto: number | null, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn, now = Date.now()): Promise<CrashResult> {
    if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
    if (auto !== null && (!Number.isInteger(auto) || auto < MIN_AUTO || auto > MAX_CRASH)) return { ok: false, error: "Auto cash-out must be between 1.01x and 1000x." };
    const r = await liveRound(now);
    if (now >= ms(r.starts_at) - 300) return { ok: false, error: "This round has taken off. Bet on the next one." };
    const blocked = await rgBetBlock(userId, "real", stake, false);
    if (blocked) return { ok: false, error: blocked };
    return withLock(`funding:${userId}`, async (): Promise<CrashResult> => {
      const balance = await betBalance(userId, "real");
      if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
      const id = G.betId(r.n, userId);
      const ref = `${G.ref}-${randomBytes(4).toString("hex").toUpperCase()}`;
      const at = nowIso();
      const a = audit?.(`placed ${G.name} bet ${ref} · round ${r.n} · stake ${naira(stake)}${auto ? ` · auto ${formatX(auto)}` : ""}`, ref);
      try {
        await transact([
          op.create(G.bets, id, { user_id: userId, round: r.n, stake, auto, status: "open", cashout: null, payout: null, ref, created_at: at, settled_at: null }),
          op.create("ledger_entries", `${G.ledger}s${id}`.slice(0, 80), { user_id: userId, wallet: "funding", amount: -stake, kind: "crash_stake", status: "completed", ref, description: `${G.name} bet · round ${r.n}`, provider: G.key, created_at: at }),
          ...(a ? [a] : []),
        ]);
      } catch (e) {
        if (isConflict(e)) return { ok: false, error: "You already have a bet on this round." };
        throw e;
      }
      return { ok: true, message: `Bet placed: ${naira(stake)}${auto ? `, cashing out at ${formatX(auto)}` : ""}. Good luck!` };
    });
  }

  /** Pay a bet at multiplier x (x100), capped at the maximum payout. Under the bet's lock; fixed id, so once only. */
  async function pay(bet: Row<BetRow>, x: number, limits: BetLimits, how: string): Promise<number> {
    const payout = Math.min(Math.floor((bet.stake * x) / 100), limits.maxPayout);
    const at = nowIso();
    try {
      await transact([
        op.update(G.bets, bet.$id, { status: "won", cashout: x, payout, settled_at: at }),
        op.create("ledger_entries", `${G.ledger}w${bet.$id}`.slice(0, 80), { user_id: bet.user_id, wallet: "funding", amount: payout, kind: "crash_win", status: "completed", ref: `${bet.ref}-W`, description: `${G.name} ${how} at ${formatX(x)} · round ${bet.round}`, provider: G.key, created_at: at }),
      ]);
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
    return payout;
  }

  /** Cash out the member's bet on the flying round, at the multiplier on the server's clock. */
  async function cashOutCrash(userId: string, limits: BetLimits = DEFAULT_LIMITS, now = Date.now()): Promise<CrashResult> {
    const r = await liveRound(now);
    const id = G.betId(r.n, userId);
    return withLock(`${G.key}bet:${id}`, async (): Promise<CrashResult> => {
      const bet = await get<BetRow>(G.bets, id);
      if (!bet) return { ok: false, error: "You have no bet on this round." };
      if (bet.status !== "open") return { ok: false, error: bet.status === "won" ? `Already cashed out at ${formatX(bet.cashout ?? 0)}.` : "This bet has lost." };
      const t = Date.now();
      if (t < ms(r.starts_at)) return { ok: false, error: "The rocket hasn't taken off yet." };
      let x = multiplierAt(t - ms(r.starts_at));
      if (bet.auto && x >= bet.auto) x = bet.auto;
      if (t >= ms(r.ends_at) || x >= r.crash) return { ok: false, error: `Too late: it crashed at ${formatX(r.crash)}.` };
      const won = await pay(bet, x, limits, "cash-out");
      return { ok: true, message: `Cashed out at ${formatX(x)}: ${naira(won)} added to your wallet.` };
    });
  }

  /** Pay a member's auto cash-out as soon as the rocket passes it (rather than waiting for the crash). */
  async function autoCashOut(r: Row<RoundRow>, userId: string, limits: BetLimits, now: number): Promise<void> {
    const id = G.betId(r.n, userId);
    const peek = await get<BetRow>(G.bets, id);
    if (!peek || peek.status !== "open" || !peek.auto || peek.auto >= r.crash || multiplierAt(now - ms(r.starts_at)) < peek.auto) return;
    await withLock(`${G.key}bet:${id}`, async () => {
      const bet = await get<BetRow>(G.bets, id);
      if (bet?.status === "open" && bet.auto) await pay(bet, bet.auto, limits, "auto cash-out");
    });
  }

  /** Settle every open bet on rounds that have crashed: auto cash-outs below the crash point win, the rest lose. */
  async function settleEnded(now = Date.now(), limits: BetLimits = DEFAULT_LIMITS): Promise<number> {
    const r = await sql<{ id: string }>(
      `SELECT b.id FROM ${tableName(G.bets)} b JOIN ${tableName(G.rounds)} c ON c.n = b.round WHERE b.status = 'open' AND c.ends_at <= $1 LIMIT 200`,
      [new Date(now).toISOString()],
    );
    let n = 0;
    for (const { id } of r.rows) {
      await withLock(`${G.key}bet:${id}`, async () => {
        const bet = await get<BetRow>(G.bets, id);
        if (!bet || bet.status !== "open") return;
        const round = await get<RoundRow>(G.rounds, `${G.roundPrefix}${bet.round}`);
        if (!round) return;
        if (bet.auto && bet.auto < round.crash) await pay(bet, bet.auto, limits, "auto cash-out");
        else await transact([op.update(G.bets, id, { status: "lost", payout: 0, settled_at: nowIso() })]);
        n++;
      });
    }
    return n;
  }


  /** A member's latest Rocket bets with each round's crash point. */
  async function myCrashBets(userId: string, limit = 10): Promise<CrashBetView[]> {
    const { rows } = await list<BetRow>(G.bets, [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
    const rounds = rows.length ? await listAll<RoundRow>(G.rounds, [Q.equal("n", rows.map((b) => b.round))]) : [];
    const now = Date.now();
    const crashOf = new Map(rounds.filter((c) => ms(c.ends_at) <= now).map((c) => [c.n, c.crash]));
    return rows.map((b) => ({ ref: b.ref, round: b.round, stake: b.stake, status: b.status, cashout: b.cashout, payout: b.payout, crash: crashOf.get(b.round) ?? null, createdAt: b.created_at }));
  }

  /** House figures for admins: staked, paid and margin over the last `days`. */
  async function crashTotals(days = 7): Promise<{ bets: number; staked: number; paid: number }> {
    const r = await sql<{ bets: number; staked: number; paid: number }>(
      `SELECT COUNT(*)::bigint AS bets, COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(payout), 0)::bigint AS paid FROM ${tableName(G.bets)} WHERE created_at > $1`,
      [new Date(Date.now() - days * 86_400_000).toISOString()],
    );
    const x = r.rows[0];
    return { bets: Number(x?.bets ?? 0), staked: Number(x?.staked ?? 0), paid: Number(x?.paid ?? 0) };
  }
  return { liveRound, crashState, placeCrashBet, cashOutCrash, settleEnded, myCrashBets, crashTotals };
}

const rocket = crashEngine(ROCKET);
export const { liveRound, crashState, placeCrashBet, cashOutCrash, settleEnded, myCrashBets, crashTotals } = rocket;
export const jet = crashEngine(JET);
export const danfo = crashEngine(DANFO);
