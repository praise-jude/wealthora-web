/**
 * Live Wheel bets: real money only. Each spin's segment comes from the virtual-games secret (HMAC per spin) and is never sent
 * before the spin time; bets close 10 seconds early and roll to the next spin. Winnings use fixed row ids.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { get, isConflict, list, newId, nowIso, op, Q, tableName, transact, withLock, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { secret } from "./virtual.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { LW_CLOSE_MS, LW_SEGMENTS, LW_VALUES, lwSpinAt, lwSpinFor } from "../lib/livewheel.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type BetRow = { user_id: string; spin: number; value: number; stake: number; status: string; payout: number | null; ref: string; created_at: string; settled_at: string | null };

/** The segment index the wheel stops on for spin n, or null before the spin time. */
export async function lwResult(n: number, now = Date.now()): Promise<number | null> {
  if (now < lwSpinAt(n)) return null;
  const s = await secret();
  return createHmac("sha256", s).update(`livewheel:${n}`).digest().readUInt32BE(0) % LW_SEGMENTS.length;
}

export type LwResult = { ok: false; error: string } | { ok: true; ref: string; spin: number; balance: number };

export async function placeLw(userId: string, value: number, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn, now = Date.now()): Promise<LwResult> {
  if (!(LW_VALUES as readonly number[]).includes(value)) return { ok: false, error: "Choose 2x, 4x, 6x, 12x or 24x." };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  if (stake * value > limits.maxPayout) return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. Lower your stake.` };
  let spin = lwSpinFor(now);
  if (now >= lwSpinAt(spin) - LW_CLOSE_MS) spin += 1;
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<LwResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake.` };
    const id = newId();
    const ref = `LWH-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const a = audit?.(`played Live Wheel ${ref} · spin ${spin} · ${value}x · stake ${naira(stake)}`, ref);
    await transact([
      op.create("wheel_bets", id, { user_id: userId, spin, value, stake, status: "open", payout: null, ref, created_at: at, settled_at: null }),
      op.create("ledger_entries", `wls${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref, description: `Live Wheel · ${value}x`, provider: "games", created_at: at }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, spin, balance: balance - stake };
  });
}

/** Settle open bets of spins that have happened (anyone's). */
export async function settleLw(now = Date.now()): Promise<number> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("wheel_bets")} WHERE status = 'open' AND spin < $1 ORDER BY spin LIMIT 300`, [lwSpinFor(now)]);
  let done = 0;
  for (const { id } of r.rows) {
    await withLock(`lw:${id}`, async () => {
      const b = await get<BetRow>("wheel_bets", id);
      if (!b || b.status !== "open") return;
      const seg = await lwResult(b.spin, now);
      if (seg === null) return;
      const won = LW_SEGMENTS[seg] === b.value;
      const payout = won ? b.stake * b.value : 0;
      const at = nowIso();
      try {
        await transact([
          op.update("wheel_bets", b.$id, { status: won ? "won" : "lost", payout, settled_at: at }),
          ...(won ? [op.create("ledger_entries", `wlw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${b.ref}-W`, description: `Live Wheel ${b.value}x win`, provider: "games", created_at: at })] : []),
        ]);
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
      done++;
    });
  }
  return done;
}

export type LwTicket = { ref: string; spin: number; value: number; stake: number; status: string; payout: number | null; createdAt: string };
export async function myLw(userId: string, limit = 15): Promise<LwTicket[]> {
  const { rows } = await list<BetRow>("wheel_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((b: Row<BetRow>) => ({ ref: b.ref, spin: b.spin, value: b.value, stake: b.stake, status: b.status, payout: b.payout, createdAt: b.created_at }));
}

/** The last `n` spins' values, newest first (for the history strip). */
export async function lwHistory(n = 15, now = Date.now()): Promise<number[]> {
  const cur = lwSpinFor(now);
  const out: number[] = [];
  for (let k = 1; k <= n; k++) {
    const seg = await lwResult(cur - k, now);
    if (seg !== null) out.push(LW_SEGMENTS[seg]!);
  }
  return out;
}
