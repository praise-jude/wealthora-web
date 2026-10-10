/**
 * Wealth Coins: members earn 1 coin for every ₦100 of real money they stake (sports, virtuals, games, from COINS_START), and swap
 * coins for free bets in the shop. The balance is never stored: it is coins earned (from the ledger) less coins spent (coin_spends),
 * worked out under the member's coin lock, so it can't be spent twice. The prices give back about 0.5% of stakes.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { list, newId, nowIso, op, Q, tableName, transact, withLock } from "./appwrite.ts";
import { freeBetOps } from "./promos.ts";
import { grantAirtime } from "./airtime.ts";
import { sql } from "./sql.ts";
import { STAKE_KINDS } from "./turnover.ts";

/** Stakes count from the day the shop opened. */
export const COINS_START = "2026-10-08T00:00:00.000Z";
/** Kobo staked per coin (₦100). */
export const KOBO_PER_COIN = 10_000;
const MAX_PER_DAY = 5;

export type ShopItem = { key: string; name: string; blurb: string; cost: number; freeBet: number; minOdds: number; days: number; airtime?: number };
export const SHOP: ShopItem[] = [
  { key: "air100", name: "₦100 airtime", blurb: "Any network, sent to your phone. Claim it under Rewards.", cost: 250, freeBet: 0, minOdds: 0, days: 0, airtime: 10_000 },
  { key: "fb100", name: "₦100 free bet", blurb: "Any bet at odds 1.50 or more. Valid 7 days.", cost: 200, freeBet: 10_000, minOdds: 150, days: 7 },
  { key: "fb500", name: "₦500 free bet", blurb: "Any bet at odds 1.50 or more. Valid 7 days.", cost: 900, freeBet: 50_000, minOdds: 150, days: 7 },
  { key: "fb1000", name: "₦1,000 free bet", blurb: "Any bet at odds 1.50 or more. Valid 14 days.", cost: 1_700, freeBet: 100_000, minOdds: 150, days: 14 },
  { key: "fb2500", name: "₦2,500 free bet", blurb: "The big one. Odds 2.00 or more. Valid 14 days.", cost: 4_000, freeBet: 250_000, minOdds: 200, days: 14 },
];

export type CoinState = { earned: number; spent: number; balance: number; staked: number; recent: { item: string; cost: number; at: string }[] };

export async function coinState(userId: string): Promise<CoinState> {
  const [st, sp] = await Promise.all([
    sql<{ n: number }>(
      `SELECT COALESCE(-SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind = ANY($2) AND created_at >= $3`,
      [userId, STAKE_KINDS, COINS_START],
    ),
    sql<{ n: number }>(`SELECT COALESCE(SUM(cost), 0)::bigint AS n FROM ${tableName("coin_spends")} WHERE user_id = $1`, [userId]),
  ]);
  const staked = Math.max(0, Number(st.rows[0]?.n ?? 0));
  const earned = Math.floor(staked / KOBO_PER_COIN);
  const spent = Number(sp.rows[0]?.n ?? 0);
  const { rows } = await list<{ item: string; cost: number; created_at: string }>("coin_spends", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(10)]);
  return { earned, spent, balance: Math.max(0, earned - spent), staked, recent: rows.map((r) => ({ item: SHOP.find((s) => s.key === r.item)?.name ?? r.item, cost: r.cost, at: r.created_at })) };
}

export type RedeemResult = { ok: true; message: string; balance: number } | { ok: false; error: string };

export async function redeem(userId: string, key: string): Promise<RedeemResult> {
  const item = SHOP.find((s) => s.key === key);
  if (!item) return { ok: false, error: "That item isn't in the shop." };
  return withLock(`coins:${userId}`, async (): Promise<RedeemResult> => {
    const today = new Date(Date.now() - 86_400_000).toISOString();
    const n = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("coin_spends")} WHERE user_id = $1 AND created_at > $2`, [userId, today]);
    if (Number(n.rows[0]!.n) >= MAX_PER_DAY) return { ok: false, error: `You can swap coins ${MAX_PER_DAY} times a day. Come back tomorrow.` };
    const st = await coinState(userId);
    if (st.balance < item.cost) return { ok: false, error: `You need ${item.cost.toLocaleString("en-US")} coins; you have ${st.balance.toLocaleString("en-US")}. Every ₦100 you stake earns 1 coin.` };
    const id = newId();
    if (item.airtime) {
      await transact([op.create("coin_spends", id, { user_id: userId, item: item.key, cost: item.cost, created_at: nowIso() })]);
      await grantAirtime(`arC${id}`, userId, item.airtime, "Swapped from Wealth Coins");
      return { ok: true, message: `Done! Claim your ${item.name} under Rewards: pick your network and number.`, balance: st.balance - item.cost };
    }
    await transact([
      op.create("coin_spends", id, { user_id: userId, item: item.key, cost: item.cost, created_at: nowIso() }),
      ...freeBetOps({ userId, amount: item.freeBet, minOdds: item.minOdds, days: item.days, source: "coins", note: `Wealth Coins: ${item.name}` }, `fk${id}`),
    ]);
    return { ok: true, message: `Done! Your ${item.name} is ready in your bet slip.`, balance: st.balance - item.cost };
  });
}
