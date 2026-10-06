/**
 * Free bets: a stake the house pays for. If the bet wins the member keeps the winnings (not the stake); if it loses nothing
 * is owed. Each free bet has a minimum total odds and an expiry date, which are its wagering rules.
 *
 * Plain TypeScript with explicit .ts imports (like betting.ts) so it runs inside Next.js and from Node scripts/tests.
 * Never import this from a client component.
 */
import { isConflict, list, newId, nowIso, op, Q, tableName, transact, type Op } from "./appwrite.ts";
import { sql } from "./sql.ts";
import type { FreeBetRow } from "./betting.ts";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const DAY = 86_400_000;

export type FreeBetGrant = { userId: string; amount: number; minOdds: number; days: number; source: "welcome" | "admin" | "promo"; note?: string; grantedBy?: string | null };

/** The operations that give a member a free bet and tell them. Add your audit row and run them in one transaction. */
export function freeBetOps(g: FreeBetGrant, rowId = newId()): Op[] {
  const now = nowIso();
  return [
    op.create("free_bets", rowId, {
      user_id: g.userId, amount: g.amount, status: "available", min_odds: g.minOdds, expires_at: new Date(Date.now() + g.days * DAY).toISOString(), source: g.source,
      note: g.note?.slice(0, 200) || null, bet_id: null, granted_by: g.grantedBy ?? null, created_at: now,
    }),
    op.create("notifications", newId(), {
      user_id: g.userId, title: `You have a ${naira(g.amount)} free bet`,
      body: `Use it on any bet with total odds of ${(g.minOdds / 100).toFixed(2)} or more within ${g.days} day${g.days === 1 ? "" : "s"}. If it wins you keep the winnings. Choose it in your bet slip.`,
      read_at: null, created_at: now,
    }),
  ];
}

/**
 * Give the welcome free bet after a member's first qualifying deposit. Safe to call after every deposit: the row id is
 * derived from the member, so it can only ever be given once. Never throws, so it can't break the deposit that triggered it.
 * Amounts are kobo. `amount` 0 switches the offer off.
 */
export async function grantWelcomeFreeBet(userId: string, cfg: { amount: number; minOdds: number; days: number; minDeposit: number }, audit?: (action: string, target: string) => Op | null): Promise<boolean> {
  try {
    if (cfg.amount <= 0) return false;
    const r = await sql<{ n: number }>(
      `SELECT COUNT(*)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND wallet = 'funding' AND status = 'completed' AND kind IN ('deposit', 'crypto_deposit') AND amount >= $2`,
      [userId, cfg.minDeposit],
    );
    if (Number(r.rows[0]?.n ?? 0) < 1) return false;
    const a = audit?.(`gave the welcome free bet (${naira(cfg.amount)}) to ${userId}`, userId);
    await transact([...freeBetOps({ userId, amount: cfg.amount, minOdds: cfg.minOdds, days: cfg.days, source: "welcome", note: "Welcome free bet" }, `fbw${userId}`), ...(a ? [a] : [])]);
    return true;
  } catch (e) {
    if (!isConflict(e)) console.error("[promos] could not give the welcome free bet", e);
    return false;
  }
}

export type FreeBetView = { id: string; amount: number; minOdds: number; expiresAt: string; status: "available" | "used" | "expired" | "cancelled"; note: string | null };

/** A member's free bets, newest first. One whose date has passed shows as expired (and is marked so). */
export async function listFreeBets(userId: string, limit = 30): Promise<FreeBetView[]> {
  const { rows } = await list<FreeBetRow>("free_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const now = Date.now();
  const lapsed = rows.filter((r) => r.status === "available" && new Date(r.expires_at).getTime() <= now);
  if (lapsed.length) await transact(lapsed.map((r) => op.update("free_bets", r.$id, { status: "expired" }))).catch(() => {});
  return rows.map((r) => ({
    id: r.$id, amount: r.amount, minOdds: r.min_odds, expiresAt: r.expires_at, note: r.note,
    status: lapsed.includes(r) ? "expired" : (r.status as FreeBetView["status"]),
  }));
}
