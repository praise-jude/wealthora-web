import "server-only";
import { get, listAll, newId, nowIso, op, Q, tableName, transact } from "./appwrite";
import { sql } from "./sql";

/**
 * Match reminders: a member taps "Remind me" on a match and gets one notification about 15 minutes before kick-off (to bet or
 * watch) and one with the final score. Notifications go out through the member's own alert channels (push, email, SMS, WhatsApp).
 * Row id = user id + ":" + fixture id, so a member follows a match once. Checked on every auto-repair run (about every 10 minutes).
 */
type Follow = { user_id: string; fixture_id: string; kickoff_sent: boolean | null; result_sent: boolean | null; created_at: string };
type Fx = { home: string; away: string; starts_at: string; status: string; home_score: number | null; away_score: number | null };
const MAX_FOLLOWS = 30;

export async function isFollowing(userId: string, fixtureId: string): Promise<boolean> {
  return Boolean(await get("match_follows", `${userId}:${fixtureId}`).catch(() => null));
}

/** Follow or unfollow a match. Returns the new state, or an error. */
export async function toggleFollow(userId: string, fixtureId: string): Promise<{ ok: true; following: boolean } | { ok: false; error: string }> {
  const id = `${userId}:${fixtureId}`;
  if (await get("match_follows", id).catch(() => null)) {
    await transact([op.delete("match_follows", id)]);
    return { ok: true, following: false };
  }
  const f = await get<Fx>("fixtures", fixtureId).catch(() => null);
  if (!f || f.status === "settled" || f.status === "void") return { ok: false, error: "This match has finished." };
  const n = await sql<{ n: number }>(`SELECT COUNT(*)::int AS n FROM ${tableName("match_follows")} WHERE user_id = $1 AND COALESCE(result_sent, false) = false`, [userId]);
  if (Number(n.rows[0]?.n ?? 0) >= MAX_FOLLOWS) return { ok: false, error: `You can follow up to ${MAX_FOLLOWS} matches at once.` };
  await transact([op.create("match_follows", id, { user_id: userId, fixture_id: fixtureId, kickoff_sent: Date.parse(f.starts_at) < Date.now(), result_sent: false, created_at: nowIso() })]);
  return { ok: true, following: true };
}

/** Send what's due: kick-off reminders (within 20 minutes of kick-off) and final scores. Returns how many went out. */
export async function sendMatchReminders(now = Date.now()): Promise<number> {
  const due = await listAll<Follow>("match_follows", [Q.equal("result_sent", false), Q.limit(2000)]);
  if (!due.length) return 0;
  const fixtures = new Map<string, Fx | null>();
  for (const id of new Set(due.map((d) => d.fixture_id))) fixtures.set(id, await get<Fx>("fixtures", id).catch(() => null));
  let sent = 0;
  for (const d of due) {
    const f = fixtures.get(d.fixture_id);
    const at = nowIso();
    if (!f || f.status === "void") {
      await transact([op.update("match_follows", d.$id, { result_sent: true })]).catch(() => {});
      continue;
    }
    const ko = Date.parse(f.starts_at);
    if (!d.kickoff_sent && ko - now <= 20 * 60_000 && ko > now - 5 * 60_000) {
      const mins = Math.max(1, Math.round((ko - now) / 60_000));
      await transact([
        op.update("match_follows", d.$id, { kickoff_sent: true }),
        op.create("notifications", newId(), { user_id: d.user_id, title: `${f.home} v ${f.away} starts in ${mins} min`, body: "Your match is about to kick off. Live odds and live scores are on the site.", read_at: null, created_at: at }),
      ]).then(() => sent++, () => {});
    } else if (!d.kickoff_sent && ko <= now - 5 * 60_000) {
      await transact([op.update("match_follows", d.$id, { kickoff_sent: true })]).catch(() => {});
    }
    if (f.status === "settled" && f.home_score !== null && f.away_score !== null) {
      await transact([
        op.update("match_follows", d.$id, { result_sent: true, kickoff_sent: true }),
        op.create("notifications", newId(), { user_id: d.user_id, title: `Full time: ${f.home} ${f.home_score}–${f.away_score} ${f.away}`, body: "See today's other matches and tomorrow's AI tips on the site.", read_at: null, created_at: at }),
      ]).then(() => sent++, () => {});
    }
  }
  return sent;
}
