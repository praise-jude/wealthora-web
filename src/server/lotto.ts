/**
 * Lucky 6: pick 6 numbers from 1–48; every 5 minutes 12 balls are drawn. Real money only. The draw comes from the same secret as
 * Virtual Football (HMAC of the draw number), so it is fixed in advance but unknown to anyone without the secret, and it is never
 * sent to a browser before the draw time. Bets close 10 seconds before the draw; winnings are paid with fixed row ids.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { createHmac, randomBytes } from "node:crypto";
import { get, list, newId, nowIso, op, Q, tableName, transact, withLock, isConflict, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { sql } from "./sql.ts";
import { secret } from "./virtual.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { formatMult, LOTTO_CLOSE_MS, LOTTO_DRAWN, LOTTO_NUMBERS, LOTTO_PAYS, LOTTO_PICK, lottoDrawAt, lottoDrawFor } from "../lib/games.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type BetRow = { user_id: string; draw: number; picks: string; stake: number; status: string; hits: number | null; mult: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };

/** The 12 balls of draw n, in the order they come out. null before the draw time. */
export async function lottoBalls(n: number, now = Date.now()): Promise<number[] | null> {
  if (now < lottoDrawAt(n)) return null;
  const s = await secret();
  const all = Array.from({ length: LOTTO_NUMBERS }, (_, i) => i + 1);
  for (let i = all.length - 1; i > 0; i--) {
    const j = createHmac("sha256", s).update(`lotto:${n}:${i}`).digest().readUInt32BE(0) % (i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all.slice(0, LOTTO_DRAWN);
}

export type LottoResult = { ok: false; error: string } | { ok: true; ref: string; draw: number; balance: number };

export async function placeLotto(userId: string, picks: number[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn, now = Date.now()): Promise<LottoResult> {
  const clean = [...new Set(picks.map(Number))].sort((a, b) => a - b);
  if (clean.length !== LOTTO_PICK || clean.length !== picks.length || clean.some((n) => !Number.isInteger(n) || n < 1 || n > LOTTO_NUMBERS)) return { ok: false, error: `Pick ${LOTTO_PICK} different numbers from 1 to ${LOTTO_NUMBERS}.` };
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
  // Too close to the draw: the ticket goes into the next one.
  let draw = lottoDrawFor(now);
  if (now >= lottoDrawAt(draw) - LOTTO_CLOSE_MS) draw += 1;
  const blocked = await rgBetBlock(userId, "real", stake, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<LottoResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
    const id = newId();
    const ref = `LK6-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const a = audit?.(`played Lucky 6 ${ref} · draw ${draw} · ${clean.join(", ")} · stake ${naira(stake)}`, ref);
    await transact([
      op.create("lotto_bets", id, { user_id: userId, draw, picks: JSON.stringify(clean), stake, status: "open", hits: null, mult: null, payout: null, ref, created_at: at, settled_at: null }),
      op.create("ledger_entries", `ls${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref, description: `Lucky 6 · draw ${draw % 100_000}`, provider: "games", created_at: at }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, ref, draw, balance: balance - stake };
  });
}

/** Settle open tickets of draws that have happened (anyone's; up to 300 at a time). */
export async function settleLotto(now = Date.now(), limits: BetLimits = DEFAULT_LIMITS): Promise<number> {
  const r = await sql<{ id: string }>(`SELECT id FROM ${tableName("lotto_bets")} WHERE status = 'open' AND draw < $1 ORDER BY draw LIMIT 300`, [lottoDrawFor(now)]);
  let done = 0;
  for (const { id } of r.rows) {
    await withLock(`lotto:${id}`, async () => {
      const b = await get<BetRow>("lotto_bets", id);
      if (!b || b.status !== "open") return;
      const balls = await lottoBalls(b.draw, now);
      if (!balls) return;
      const hits = (JSON.parse(b.picks) as number[]).filter((n) => balls.includes(n)).length;
      const mult = LOTTO_PAYS[hits] ?? 0;
      const payout = mult ? Math.min(Math.floor((b.stake * mult) / 100), limits.maxPayout) : 0;
      const at = nowIso();
      try {
        await transact([
          op.update("lotto_bets", b.$id, { status: payout ? "won" : "lost", hits, mult, payout, settled_at: at }),
          ...(payout
            ? [
                op.create("ledger_entries", `lw${b.$id}`, { user_id: b.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${b.ref}-W`, description: `Lucky 6: ${hits} numbers (${formatMult(mult)})`, provider: "games", created_at: at }),
                op.create("notifications", newId(), { user_id: b.user_id, title: `Lucky 6: you matched ${hits}!`, body: `Ticket ${b.ref} won ${naira(payout)}. It's in your wallet.`, read_at: null, created_at: at }),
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

export type LottoTicket = { ref: string; draw: number; picks: number[]; stake: number; status: string; hits: number | null; payout: number | null; createdAt: string };
export async function myLotto(userId: string, limit = 15): Promise<LottoTicket[]> {
  const { rows } = await list<BetRow>("lotto_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((b: Row<BetRow>) => ({ ref: b.ref, draw: b.draw, picks: JSON.parse(b.picks) as number[], stake: b.stake, status: b.status, hits: b.hits, payout: b.payout, createdAt: b.created_at }));
}

