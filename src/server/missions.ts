/**
 * Daily missions and streaks. Progress is counted from what members actually do (bets, Predict & Win entries, days they open
 * the dashboard). A finished mission is claimed once per period (fixed row ids). Rewards follow the money in use: a free bet with
 * real money, play money in demo.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, isConflict, nowIso, op, tableName, transact } from "./appwrite.ts";
import { sql } from "./sql.ts";
import { freeBetOps } from "./promos.ts";
import { weekKey, weekStart } from "../lib/vip.ts";

export type MissionDef = { id: string; title: string; detail: string; reward: number; goal: number; period: "day" | "week" };
/** Rewards are kobo. */
export const MISSIONS: MissionDef[] = [
  { id: "bets3", title: "Place 3 bets today", detail: "Sportsbook or Virtual Football, any stake.", reward: 100_00, goal: 3, period: "day" },
  { id: "acca5", title: "Back a 5-pick accumulator", detail: "One accumulator with 5 or more picks today.", reward: 200_00, goal: 1, period: "day" },
  { id: "virtual", title: "Play Virtual Football", detail: "Place 2 virtual bets today.", reward: 100_00, goal: 2, period: "day" },
  { id: "predict", title: "Enter Predict & Win", detail: "Make your predictions in this week's free round.", reward: 150_00, goal: 1, period: "week" },
  { id: "streak5", title: "5-day streak", detail: "Open your dashboard on 5 days in a row.", reward: 300_00, goal: 5, period: "week" },
];

const DAY = 86_400_000;
const lagosDay = (t: number) => new Date(t + 3_600_000).toISOString().slice(0, 10);
const dayStart = (t: number) => Date.parse(`${lagosDay(t)}T00:00:00+01:00`);

/** Remember that the member opened the dashboard today (for streaks). Cheap and safe to call on every visit. */
export async function markVisit(userId: string, now = Date.now()): Promise<void> {
  const day = lagosDay(now);
  try {
    await create("user_days", `ud${userId}${day.replace(/-/g, "")}`, { user_id: userId, day, created_at: nowIso() });
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
}

/** Days in a row, up to today, the member opened the dashboard. */
async function streak(userId: string, now: number): Promise<number> {
  const r = await sql<{ day: string }>(`SELECT day FROM ${tableName("user_days")} WHERE user_id = $1 AND day >= $2 ORDER BY day DESC`, [userId, lagosDay(now - 30 * DAY)]);
  const days = new Set(r.rows.map((x) => x.day));
  let n = 0;
  while (days.has(lagosDay(now - n * DAY))) n++;
  return n;
}

export type MissionView = MissionDef & { progress: number; done: boolean; claimed: boolean; periodKey: string };

export async function missionsFor(userId: string, mode: "real" | "demo", now = Date.now()): Promise<MissionView[]> {
  const today = new Date(dayStart(now)).toISOString();
  const week = weekStart(now);
  const [bets, accas, virtuals, predicted, days, claims] = await Promise.all([
    sql<{ n: number }>(
      `SELECT ((SELECT COUNT(*) FROM ${tableName("bets")} WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND status <> 'edited' AND created_at >= $3)
             + (SELECT COUNT(*) FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND created_at >= $3))::int AS n`,
      [userId, mode, today],
    ),
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("bets")} WHERE user_id = $1 AND COALESCE(wallet, 'demo') = $2 AND status <> 'edited' AND legs >= 5 AND created_at >= $3`, [userId, mode, today]),
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("virtual_bets")} WHERE user_id = $1 AND wallet = $2 AND created_at >= $3`, [userId, mode, today]),
    sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("predict_entries")} WHERE user_id = $1 AND updated_at >= $2`, [userId, new Date(week).toISOString()]),
    streak(userId, now),
    sql<{ id: string }>(`SELECT id FROM ${tableName("mission_claims")} WHERE user_id = $1 AND created_at >= $2`, [userId, new Date(week - DAY).toISOString()]),
  ]);
  const claimed = new Set(claims.rows.map((c) => c.id));
  const counts: Record<string, number> = { bets3: Number(bets.rows[0]?.n ?? 0), acca5: Number(accas.rows[0]?.n ?? 0), virtual: Number(virtuals.rows[0]?.n ?? 0), predict: Number(predicted.rows[0]?.n ?? 0), streak5: days };
  return MISSIONS.map((m) => {
    const periodKey = m.period === "day" ? lagosDay(now) : weekKey(week);
    const progress = Math.min(m.goal, counts[m.id] ?? 0);
    return { ...m, progress, done: progress >= m.goal, claimed: claimed.has(claimId(userId, m.id, periodKey)), periodKey };
  });
}

const claimId = (userId: string, mission: string, periodKey: string) => `mc${userId}${mission}${periodKey.replace(/-/g, "")}`.slice(0, 80);

/** Claim a finished mission's reward. Once per mission per day or week. */
export async function claimMission(userId: string, missionId: string, mode: "real" | "demo"): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const m = (await missionsFor(userId, mode)).find((x) => x.id === missionId);
  if (!m) return { ok: false, error: "That mission wasn't found." };
  if (!m.done) return { ok: false, error: "Finish the mission first." };
  if (m.claimed) return { ok: false, error: "You've already claimed this one." };
  const id = claimId(userId, m.id, m.periodKey);
  const at = nowIso();
  const naira = `₦${(m.reward / 100).toLocaleString("en-US")}`;
  try {
    await transact([
      op.create("mission_claims", id, { user_id: userId, mission: m.id, period: m.periodKey, reward: m.reward, wallet: mode, created_at: at }),
      ...(mode === "real"
        ? freeBetOps({ userId, amount: m.reward, minOdds: 150, days: 3, source: "promo", note: `Mission: ${m.title}` }, `fbm${id.slice(2)}`.slice(0, 80))
        : [op.create("play_entries", `pm${id.slice(2)}`.slice(0, 80), { user_id: userId, amount: m.reward, kind: "mission", ref: `MIS-${m.id.toUpperCase()}`, description: `Mission: ${m.title}`, created_at: at })]),
    ]);
  } catch (e) {
    if (isConflict(e)) return { ok: false, error: "You've already claimed this one." };
    throw e;
  }
  return { ok: true, message: mode === "real" ? `Claimed! A ${naira} free bet is in your bet slip (odds 1.50+, 3 days).` : `Claimed! ${naira} (demo) was added to your balance.` };
}
