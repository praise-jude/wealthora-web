/**
 * Draw games on a fixed clock: Keno 80 (20 of 80 every 4 minutes) and Lotto 5/90 (5 of 90 every 5 minutes). Real money only.
 * The balls of each draw come from the virtual-games secret (HMAC per draw) and are never sent before the draw time; tickets
 * close 10 seconds early and roll to the next draw. Winnings use fixed row ids.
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
import { DRAW_GAMES, drawAt, drawFor, type DrawGame, type DrawKey } from "../lib/keno80.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type Ticket = { user_id: string; draw: number; picks: string; stake: number; status: string; hits: number | null; mult: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };

/** Where each game keeps its tickets, its HMAC salt, ticket prefix and ledger row-id prefixes (stake, win). */
const STORE: Record<DrawKey, { table: string; salt: string; ref: string; stakeId: string; winId: string }> = {
  keno80: { table: "keno_bets", salt: "keno80", ref: "K80", stakeId: "ks8", winId: "kw8" },
  lotto90: { table: "l90_bets", salt: "lotto90", ref: "L90", stakeId: "q9s", winId: "q9w" },
};

export type K80Result = { ok: false; error: string } | { ok: true; ref: string; draw: number; balance: number };
export type K80Ticket = { ref: string; draw: number; picks: number[]; stake: number; status: string; hits: number | null; payout: number | null; createdAt: string };

function drawEngine(G: DrawGame) {
  const S = STORE[G.key];

  /** The balls of draw n in the order drawn, or null before the draw time. */
  async function balls(n: number, now = Date.now()): Promise<number[] | null> {
    if (now < drawAt(G, n)) return null;
    const s = await secret();
    const all = Array.from({ length: G.numbers }, (_, i) => i + 1);
    for (let i = all.length - 1; i > 0; i--) {
      const j = createHmac("sha256", s).update(`${S.salt}:${n}:${i}`).digest().readUInt32BE(0) % (i + 1);
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    return all.slice(0, G.drawn);
  }

  async function place(userId: string, picks: number[], stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn, now = Date.now()): Promise<K80Result> {
    const clean = [...new Set(picks.map(Number))].sort((a, b) => a - b);
    if (clean.length < 1 || clean.length > G.maxPick || clean.length !== picks.length || clean.some((n) => !Number.isInteger(n) || n < 1 || n > G.numbers))
      return { ok: false, error: `Pick 1 to ${G.maxPick} different numbers from 1 to ${G.numbers}.` };
    if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return { ok: false, error: `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.` };
    let draw = drawFor(G, now);
    if (now >= drawAt(G, draw) - G.closeMs) draw += 1;
    const blocked = await rgBetBlock(userId, "real", stake, false);
    if (blocked) return { ok: false, error: blocked };
    return withLock(`funding:${userId}`, async (): Promise<K80Result> => {
      const balance = await betBalance(userId, "real");
      if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
      const id = newId();
      const ref = `${S.ref}-${randomBytes(4).toString("hex").toUpperCase()}`;
      const at = nowIso();
      const a = audit?.(`played ${G.name} ${ref} · draw ${draw} · ${clean.length} numbers · stake ${naira(stake)}`, ref);
      await transact([
        op.create(S.table, id, { user_id: userId, draw, picks: JSON.stringify(clean), stake, status: "open", hits: null, mult: null, payout: null, ref, created_at: at, settled_at: null }),
        op.create("ledger_entries", `${S.stakeId}${id}`.slice(0, 80), { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref, description: `${G.name} · draw ${draw % 100_000}`, provider: "games", created_at: at }),
        ...(a ? [a] : []),
      ]);
      return { ok: true, ref, draw, balance: balance - stake };
    });
  }

  /** Settle open tickets of draws that have happened (anyone's). */
  async function settle(now = Date.now(), limits: BetLimits = DEFAULT_LIMITS): Promise<number> {
    const r = await sql<{ id: string }>(`SELECT id FROM ${tableName(S.table)} WHERE status = 'open' AND draw < $1 ORDER BY draw LIMIT 300`, [drawFor(G, now)]);
    let done = 0;
    for (const { id } of r.rows) {
      await withLock(`${S.ref}:${id}`, async () => {
        const b = await get<Ticket>(S.table, id);
        if (!b || b.status !== "open") return;
        const drawn = await balls(b.draw, now);
        if (!drawn) return;
        const picks = JSON.parse(b.picks) as number[];
        const hits = picks.filter((n) => drawn.includes(n)).length;
        const mult = G.pays[picks.length]?.[hits] ?? 0;
        const payout = mult ? Math.min(Math.floor((b.stake * mult) / 100), limits.maxPayout) : 0;
        const at = nowIso();
        try {
          await transact([
            op.update(S.table, b.$id, { status: payout ? "won" : "lost", hits, mult, payout, settled_at: at }),
            ...(payout
              ? [
                  op.create("ledger_entries", `${S.winId}${b.$id}`.slice(0, 80), { user_id: b.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${b.ref}-W`, description: `${G.name}: ${hits} of ${picks.length} (${formatMult(mult)})`, provider: "games", created_at: at }),
                  op.create("notifications", newId(), { user_id: b.user_id, title: `${G.name}: ${hits} of ${picks.length}!`, body: `Ticket ${b.ref} won ${naira(payout)}. It's in your wallet.`, read_at: null, created_at: at }),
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

  async function mine(userId: string, limit = 15): Promise<K80Ticket[]> {
    const { rows } = await list<Ticket>(S.table, [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
    return rows.map((b: Row<Ticket>) => ({ ref: b.ref, draw: b.draw, picks: JSON.parse(b.picks) as number[], stake: b.stake, status: b.status, hits: b.hits, payout: b.payout, createdAt: b.created_at }));
  }

  return { game: G, balls, place, settle, mine };
}

export const keno80 = drawEngine(DRAW_GAMES.keno80);
export const lotto90 = drawEngine(DRAW_GAMES.lotto90);
export const drawEngines = { keno80, lotto90 } as const;

export const k80Balls = keno80.balls;
export const placeK80 = keno80.place;
export const settleK80 = keno80.settle;
export const myK80 = keno80.mine;
