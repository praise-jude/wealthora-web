/**
 * Virtual racing bets (Greyhounds and Horses): real money only. Win or Place on one runner, on the race now taking bets. The
 * finishing order comes from the virtual-games secret (HMAC per race) and is only revealed when the race goes off; bets settle
 * when the race has been run, with fixed-id winnings.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { get, isConflict, list, listAll, newId, nowIso, op, Q, transact, withLock, type Op } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { secret } from "./virtual.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { rng } from "../lib/virtual.ts";
import { CLOSE_MS, finishOrder, offAt, RACE_SETUP, raceAt, raceCardFor, settledAt, wins, type RaceKind } from "../lib/vracing.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type BetRow = { user_id: string; kind: RaceKind; race: number; runner: number; market: "win" | "place"; stake: number; odds: number; potential: number; status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null };

/** Finishing order of race n, or null before it goes off. */
export async function raceResult(kind: RaceKind, n: number, now = Date.now()): Promise<number[] | null> {
  if (now < offAt(kind, n)) return null;
  const s = await secret();
  return finishOrder(raceCardFor(kind, n), rng(createHmac("sha256", s).update(`vrace:${kind}:${n}`).digest().readUInt32BE(0)));
}

export type RaceBetResult = { ok: true; ref: string; potential: number; balance: number } | { ok: false; error: string };

export async function placeRaceBet(userId: string, kind: RaceKind, n: number, runner: number, market: "win" | "place", odds: number, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<RaceBetResult> {
  const now = Date.now();
  if (!RACE_SETUP[kind]) return { ok: false, error: "Unknown race." };
  if (n !== raceAt(kind, now) || now >= offAt(kind, n) - CLOSE_MS) return { ok: false, error: "Betting on that race has closed. The next race is open now." };
  const card = raceCardFor(kind, n);
  const r = card[runner];
  if (!r || (market !== "win" && market !== "place")) return { ok: false, error: "That runner isn't in this race." };
  const price = market === "win" ? r.win : r.place;
  if (price !== odds) return { ok: false, error: "The odds on your slip are out of date. Refresh and try again." };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  const potential = Math.floor((stake * price) / 100);
  if (potential > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake.` };
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<RaceBetResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `${kind === "dogs" ? "VGH" : kind === "ludo" ? "LDR" : "VHR"}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const what = `${RACE_SETUP[kind].label} · ${r.no}. ${r.name} to ${market === "win" ? "win" : "place"}`;
    const a = audit?.(`placed ${what} ${ref} · race ${n} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("ledger_entries", `rs${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "vbet_stake", status: "completed", ref, description: what.slice(0, 290), provider: "virtual", created_at: at }),
      op.create("vr_bets", id, { user_id: userId, kind, race: n, runner, market, stake, odds: price, potential, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, potential, balance: balance - stake };
  });
}

/** Settle open race bets (anyone's) whose races have been run. */
export async function settleRaces(now = Date.now()): Promise<number> {
  const open = await listAll<BetRow>("vr_bets", [Q.equal("status", "open"), Q.limit(300)]);
  let done = 0;
  for (const b of open) {
    if (now < settledAt(b.kind, b.race)) continue;
    await withLock(`vrbet:${b.$id}`, async () => {
      const fresh = await get<BetRow>("vr_bets", b.$id);
      if (!fresh || fresh.status !== "open") return;
      const order = (await raceResult(b.kind, b.race, now))!;
      const won = wins(b.market, b.runner, order, b.kind);
      const at = nowIso();
      const ops: Op[] = [op.update("vr_bets", b.$id, { status: won ? "won" : "lost", payout: won ? b.potential : 0, settled_at: at })];
      if (won) {
        ops.push(
          op.create("ledger_entries", `rw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: b.potential, kind: "vbet_win", status: "completed", ref: `${b.ref}-W`, description: `${RACE_SETUP[b.kind].label} winnings · ${b.ref}`, provider: "virtual", created_at: at }),
          op.create("notifications", newId(), { user_id: b.user_id, title: `Your ${RACE_SETUP[b.kind].noun} came in!`, body: `${b.ref} paid ${naira(b.potential)} into your wallet.`, read_at: null, created_at: at }),
        );
      }
      try {
        await transact(ops);
        done++;
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
    });
  }
  return done;
}

export type RaceBetView = { ref: string; kind: RaceKind; race: number; runner: string; market: string; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string; finished: number | null };

export async function myRaceBets(userId: string, kind: RaceKind, limit = 15): Promise<RaceBetView[]> {
  const { rows } = await list<BetRow>("vr_bets", [Q.equal("user_id", userId), Q.equal("kind", kind), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const orders = new Map<number, number[] | null>();
  for (const n of new Set(rows.map((b) => b.race))) orders.set(n, now >= settledAt(kind, n) ? await raceResult(kind, n, now) : null);
  return rows.map((b) => {
    const r = raceCardFor(kind, b.race)[b.runner]!;
    const order = orders.get(b.race);
    return {
      ref: b.ref, kind, race: b.race, runner: `${r.no}. ${r.name}`, market: b.market, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
      finished: order ? order.indexOf(b.runner) + 1 : null,
    };
  });
}
