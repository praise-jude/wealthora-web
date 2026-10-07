/**
 * Keno 80 tickets: real money only. The 20 balls of each draw come from the virtual-games secret (HMAC per draw) and are never
 * sent before the draw time; tickets close 10 seconds early and roll to the next draw. Winnings use fixed row ids.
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
import { formatMult } from "../lib/games.ts";
import { K80_CLOSE_MS, K80_DRAWN, K80_NUMBERS, K80_PAYS, k80DrawAt, k80DrawFor } from "../lib/keno80.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type Ticket = { user_id: string; draw: number; picks: string; stake: number; status: string; hits: number | null; mult: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };

/** The 20 balls of draw n in the order drawn, or null before the draw time. */
export async function k80Balls(n: number, now = Date.now()): Promise<number[] | null> {
  if (now < k80DrawAt(n)) return null;
  const s = await secret();
  const all = Array.from({ length: K80_NUMBERS }, (_, i) => i + 1);
  for (let i = all.length - 1; i > 0; i--) {
    const j = createHmac("sha256", s).update(`keno80:${n}:${i}`).digest().readUInt32BE(0) % (i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all.slice(0, K80_DRAWN);
}

export type K80Result = { ok: false; error: string } | { ok: true; ref: string; draw: number; balance: number };

export async function placeK80(userId: string, picks: number[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn, now = Date.now()): Promise<K80Result> {
  const clean = [...new Set(picks.map(Number))].sort((a, b) => a - b);
  if (clean.length < 1 || clean.length > 10 || clean.length !== picks.length || clean.some((n) => !Number.isInteger(n) || n < 1 || n > K80_NUMBERS)) return { ok: false, error: "Pick 1 to 10 different numbers from 1 to 80." };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  let draw = k80DrawFor(now);
  if (now >= k80DrawAt(draw) - K80_CLOSE_MS) draw += 1;
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<K80Result> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
    const id = newId();
    const ref = `K80-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const a = audit?.(`played Keno 80 ${ref} · draw ${draw} · ${clean.length} numbers · stake ${naira(stake)}`, ref);
    await transact([
      op.create("keno_bets", id, { user_id: userId, draw, picks: JSON.stringify(clean), stake, status: "open", hits: null, mult: null, payout: null, ref, created_at: at, settled_at: null }),
      op.create("ledger_entries", `ks8${id}`.slice(0, 80), { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref, description: `Keno 80 · draw ${draw % 100_000}`, provider: "games", created_at: at }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, draw, balance: balance - stake };
  });
}

/** Settle open tickets of draws that have happened (anyone's). */
export async function settleK80(now = Date.now(), limits: BetLimits = DEFAULT_LIMITS): Promise<number> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("keno_bets")} WHERE status = 'open' AND draw < $1 ORDER BY draw LIMIT 300`, [k80DrawFor(now)]);
  let done = 0;
  for (const { id } of r.rows) {
    await withLock(`k80:${id}`, async () => {
      const b = await get<Ticket>("keno_bets", id);
      if (!b || b.status !== "open") return;
      const balls = await k80Balls(b.draw, now);
      if (!balls) return;
      const picks = JSON.parse(b.picks) as number[];
      const hits = picks.filter((n) => balls.includes(n)).length;
      const mult = K80_PAYS[picks.length]?.[hits] ?? 0;
      const payout = mult ? Math.min(Math.floor((b.stake * mult) / 100), limits.maxPayout) : 0;
      const at = nowIso();
      try {
        await transact([
          op.update("keno_bets", b.$id, { status: payout ? "won" : "lost", hits, mult, payout, settled_at: at }),
          ...(payout
            ? [
                op.create("ledger_entries", `kw8${b.$id}`.slice(0, 80), { user_id: b.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${b.ref}-W`, description: `Keno 80: ${hits} of ${picks.length} (${formatMult(mult)})`, provider: "games", created_at: at }),
                op.create("notifications", newId(), { user_id: b.user_id, title: `Keno 80: ${hits} of ${picks.length}!`, body: `Ticket ${b.ref} won ${naira(payout)}. It's in your wallet.`, read_at: null, created_at: at }),
              ]
            : []),
        ]);
      } catch (e) {
        if (!isConflict(e)) throw e;
      }
      done++;
    });
  }
  return done;
}

export type K80Ticket = { ref: string; draw: number; picks: number[]; stake: number; status: string; hits: number | null; payout: number | null; createdAt: string };
export async function myK80(userId: string, limit = 15): Promise<K80Ticket[]> {
  const { rows } = await list<Ticket>("keno_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((b: Row<Ticket>) => ({ ref: b.ref, draw: b.draw, picks: JSON.parse(b.picks) as number[], stake: b.stake, status: b.status, hits: b.hits, payout: b.payout, createdAt: b.created_at }));
}
