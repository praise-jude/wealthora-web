/**
 * Gift a free bet: a member sends a friend a free bet paid from their own wallet. The friend gets a normal free bet (winnings are
 * theirs to keep, the free bet itself is not cash), so gifting can't be used to move cash between accounts. Only members who have
 * deposited can gift, within a per-gift and a 24-hour limit (Admin → Settings), and never while they are on a break.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { first, get, list, newId, nowIso, op, Q, tableName, transact, withLock, type Row } from "./appwrite.ts";
import { betBalance } from "./betting.ts";
import { freeBetOps } from "./promos.ts";
import { getRg } from "./rg.ts";
import { sql } from "./sql.ts";
import { normalizePhone } from "../lib/phone.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
type U = { name: string; email: string; phone: string | null; disabled: boolean | null };
export type GiftRules = { max: number; daily: number; minOdds: number; days: number };
export type GiftResult = { ok: true; message: string } | { ok: false; error: string };

/** Find a member by email or phone number. */
async function findMember(text: string): Promise<Row<U> | null> {
  const t = text.trim();
  if (t.includes("@")) return first<U>("users", [Q.equal("email", t.toLowerCase())]);
  const phone = normalizePhone(t);
  return phone ? first<U>("users", [Q.equal("phone", phone)]) : null;
}

/** Gifted in the last 24 hours (kobo). */
async function giftedToday(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COALESCE(-SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind = 'gift_sent' AND created_at > $2`,
    [userId, new Date(Date.now() - 86_400_000).toISOString()],
  );
  return Number(r.rows[0]?.n ?? 0);
}

export async function giftFreeBet(senderId: string, to: string, amount: number, rules: GiftRules): Promise<GiftResult> {
  if (rules.max <= 0) return { ok: false, error: "Gifting free bets isn't available right now." };
  if (!Number.isInteger(amount) || amount < 100 * 100) return { ok: false, error: "The smallest gift is ₦100." };
  if (amount > rules.max) return { ok: false, error: `The most you can gift at once is ${naira(rules.max)}.` };
  const friend = await findMember(to);
  if (!friend || friend.disabled) return { ok: false, error: "We couldn't find a member with that email or phone number." };
  if (friend.$id === senderId) return { ok: false, error: "You can't send a gift to yourself." };
  const rg = await getRg(senderId);
  if (rg.excluded) return { ok: false, error: "You're taking a break from betting, so you can't send gifts right now." };
  const sender = await get<U>("users", senderId);
  if (!sender || sender.disabled) return { ok: false, error: "Your account can't send gifts." };
  const dep = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("ledger_entries")} WHERE user_id = $1 AND kind IN ('deposit', 'crypto_deposit') AND status = 'completed'`, [senderId]);
  if (Number(dep.rows[0]?.n ?? 0) < 1) return { ok: false, error: "Make a deposit first, then you can gift free bets to friends." };

  return withLock(`funding:${senderId}`, async (): Promise<GiftResult> => {
    const today = await giftedToday(senderId);
    if (today + amount > rules.daily) return { ok: false, error: `You can gift up to ${naira(rules.daily)} in 24 hours${today ? ` (${naira(Math.max(0, rules.daily - today))} left)` : ""}.` };
    const balance = await betBalance(senderId, "real");
    if (balance < amount) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this gift.` };
    const id = newId();
    const at = nowIso();
    const from = sender.name.split(" ")[0] || "A friend";
    await transact([
      op.create("ledger_entries", `gf${id}`, { user_id: senderId, wallet: "funding", amount: -amount, kind: "gift_sent", status: "completed", ref: `GFT-${id.slice(0, 8).toUpperCase()}`, description: `Free bet gift to ${friend.name.split(" ")[0]}`.slice(0, 290), provider: null, created_at: at }),
      ...freeBetOps({ userId: friend.$id, amount, minOdds: rules.minOdds, days: rules.days, source: "gift", note: `Gift from ${from}`, grantedBy: senderId }, `fg${id}`),
      op.create("notifications", newId(), { user_id: friend.$id, title: `${from} sent you a free bet!`, body: `${from} gifted you a ${naira(amount)} free bet. Choose it in your bet slip under "Pay with".`, read_at: null, created_at: at }),
    ]);
    return { ok: true, message: `Sent! ${friend.name.split(" ")[0]} has a ${naira(amount)} free bet from you.` };
  });
}

export type SentGift = { to: string; amount: number; at: string };
/** Gifts a member has sent, newest first. */
export async function sentGifts(userId: string, limit = 10): Promise<SentGift[]> {
  const { rows } = await list<{ description: string; amount: number; created_at: string }>("ledger_entries", [Q.equal("user_id", userId), Q.equal("kind", "gift_sent"), Q.desc("created_at"), Q.limit(limit)]);
  return rows.map((r) => ({ to: r.description.replace("Free bet gift to ", ""), amount: -r.amount, at: r.created_at }));
}
