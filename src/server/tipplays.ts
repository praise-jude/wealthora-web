import "server-only";
import { get, nowIso, remove, tableName, update, create } from "./appwrite";
import { sql } from "./sql";
import { proUntil } from "./tipspro";

/**
 * "Tips I played": members note which AI tips they actually bet (at any bookmaker), their stake and the odds they got, and see their
 * own profit or loss as the tips are graded. Nothing here is a bet on Wealthora and no money moves; it is the member's own record.
 * A play can be added, changed or removed only while its tip is still to be played.
 */
const playId = (userId: string, tipId: string) => `pl${userId}${tipId}`.slice(0, 80);
type TipLite = { result: string; pro: boolean | null; starts_at: string };

export async function savePlay(userId: string, tipId: string, stake: number, odds: number): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(Number.isFinite(stake) && stake >= 10 && stake <= 10_000_000)) return { ok: false, error: "Enter your stake in naira (₦10 or more)." };
  if (!(Number.isFinite(odds) && odds >= 1.01 && odds <= 1000)) return { ok: false, error: "Enter the odds you got, e.g. 1.65." };
  const tip = await get<TipLite>("ai_tips", tipId).catch(() => null);
  if (!tip) return { ok: false, error: "That tip wasn't found." };
  if (tip.result !== "pending") return { ok: false, error: "That tip has already been graded." };
  if (tip.pro && !(await proUntil(userId))) return { ok: false, error: "That's a Pro tip." };
  const id = playId(userId, tipId);
  const row = { stake: Math.round(stake), odds: Math.round(odds * 100) };
  if (await get("tip_plays", id).catch(() => null)) await update("tip_plays", id, row);
  else await create("tip_plays", id, { user_id: userId, tip_id: tipId, ...row, created_at: nowIso() });
  return { ok: true };
}

export async function removePlay(userId: string, tipId: string): Promise<boolean> {
  const tip = await get<TipLite>("ai_tips", tipId).catch(() => null);
  if (!tip || tip.result !== "pending") return false;
  await remove("tip_plays", playId(userId, tipId)).catch(() => {});
  return true;
}

export type Play = { tipId: string; day: string; match: string; league: string; label: string; startsAt: string; result: string; score: string | null; pro: boolean; stake: number; odds: number; profit: number | null };

/** The member's plays over `days`, newest first, with each one's profit (naira; null while the tip is to be played) and the totals. */
export async function myPlays(userId: string, days = 90, now = Date.now()) {
  const r = await sql<{ tip_id: string; stake: number; odds: number; day: string; match: string; league: string; label: string; starts_at: string | Date; result: string; score: string | null; pro: boolean | null }>(
    `SELECT p.tip_id, p.stake, p.odds, t.day, t.match, t.league, t.label, t.starts_at, t.result, t.score, t.pro
       FROM ${tableName("tip_plays")} p JOIN ${tableName("ai_tips")} t ON t.id = p.tip_id
      WHERE p.user_id = $1 AND t.day >= $2 ORDER BY t.starts_at DESC LIMIT 500`,
    [userId, new Date(now - days * 86_400_000 + 3_600_000).toISOString().slice(0, 10)],
  );
  const plays: Play[] = r.rows.map((x) => {
    const stake = Number(x.stake), odds = Number(x.odds) / 100;
    const profit = x.result === "won" ? Math.round(stake * (odds - 1)) : x.result === "lost" ? -stake : x.result === "pending" ? null : 0;
    return { tipId: x.tip_id, day: x.day, match: x.match, league: x.league, label: x.label, startsAt: new Date(x.starts_at).toISOString(), result: x.result, score: x.score, pro: Boolean(x.pro), stake, odds, profit };
  });
  const graded = plays.filter((p) => p.result === "won" || p.result === "lost");
  const staked = graded.reduce((a, p) => a + p.stake, 0);
  const profit = graded.reduce((a, p) => a + (p.profit ?? 0), 0);
  return { plays, won: graded.filter((p) => p.result === "won").length, lost: graded.filter((p) => p.result === "lost").length, staked, profit, roi: staked ? profit / staked : null };
}
