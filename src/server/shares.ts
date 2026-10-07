/**
 * Members sharing a bet: a public page /share/<id> with a picture of the ticket (the link preview on WhatsApp, X, Facebook…),
 * a booking code so friends can load the same picks, and a sign-up link carrying the sharer's referral code.
 * The share id is random, so nobody can guess other people's tickets. Stake and winnings are shown only if the member chose to.
 */
import { randomBytes } from "node:crypto";
import { create, get, isConflict, listAll, nowIso, Q } from "./appwrite.ts";
import { createBooking, takingBets, type BetRow, type FixtureRow, type LegRow, type SelectionRow } from "./betting.ts";
import { getMany } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { tableName } from "./appwrite.ts";

type ShareRow = { bet_id: string; user_id: string; code: string | null; amounts: boolean | null; created_at: string };

const ID_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";
const newShareId = () => Array.from(randomBytes(10), (b) => ID_CHARS[b % ID_CHARS.length]).join("");
export const SHARE_RE = /^[a-hjkmnp-z2-9]{10}$/;

export type ShareResult = { ok: true; id: string; code: string | null } | { ok: false; error: string };

/** Make (or reuse) a share link for one of the member's own bets. */
export async function shareBet(userId: string, betId: string, amounts: boolean): Promise<ShareResult> {
  const bet = await get<BetRow>("bets", betId);
  if (!bet || bet.user_id !== userId) return { ok: false, error: "That bet wasn't found." };
  const existing = (await listAll<ShareRow>("shares", [Q.equal("bet_id", betId)])).find((s) => Boolean(s.amounts) === amounts);
  if (existing) return { ok: true, id: existing.$id, code: existing.code };
  const today = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("shares")} WHERE user_id = $1 AND created_at > $2`, [userId, new Date(Date.now() - 86_400_000).toISOString()]);
  if (Number(today.rows[0]?.n ?? 0) >= 50) return { ok: false, error: "You've shared a lot of tickets today. Please try again tomorrow." };

  // A booking code only while every pick can still be bet on; a finished ticket is shared without one.
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", betId)]);
  let code: string | null = null;
  if (bet.status === "open" && legs.every((l) => l.status === "open")) {
    const sels = await getMany<SelectionRow>("selections", legs.map((l) => l.selection_id));
    const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
    const open = legs.every((l) => {
      const s = sels.get(l.selection_id);
      const f = s ? fixtures.get(s.fixture_id) : undefined;
      return s && f && s.status === "open" && takingBets(f);
    });
    if (open) {
      const b = await createBooking(userId, legs.map((l) => l.selection_id));
      if (b.ok) code = b.code;
    }
  }
  for (let attempt = 0; ; attempt++) {
    const id = newShareId();
    try {
      await create("shares", id, { bet_id: betId, user_id: userId, code, amounts, created_at: nowIso() });
      return { ok: true, id, code };
    } catch (e) {
      if (!isConflict(e) || attempt > 4) throw e;
    }
  }
}

export type ShareView = {
  id: string; code: string | null; status: string; demo: boolean; odds: number;
  /** Shown only when the member chose to show amounts. */
  stake: number | null; result: number | null;
  legs: { label: string; odds: number; status: string }[];
  /** "Ada O." */
  by: string; referralCode: string;
};

/** Everything the public share page and its picture need. Null when the link doesn't exist. */
export async function getShare(id: string): Promise<ShareView | null> {
  if (!SHARE_RE.test(id)) return null;
  const share = await get<ShareRow>("shares", id);
  if (!share) return null;
  const [bet, user, legs] = await Promise.all([
    get<BetRow>("bets", share.bet_id),
    get<{ name: string; referral_code: string }>("users", share.user_id),
    listAll<LegRow>("bet_legs", [Q.equal("bet_id", share.bet_id), Q.asc("created_at")]),
  ]);
  if (!bet || !user) return null;
  const parts = user.name.trim().split(/\s+/);
  const amounts = Boolean(share.amounts);
  return {
    id, code: share.code, status: bet.status, demo: bet.wallet !== "real", odds: bet.odds,
    stake: amounts && !bet.free_bet_id ? bet.stake : null,
    result: amounts ? (bet.status === "open" ? bet.potential : (bet.payout ?? 0)) : null,
    legs: legs.map((l) => ({ label: l.label, odds: l.odds, status: l.status })),
    by: parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!,
    referralCode: user.referral_code,
  };
}
