import "server-only";
import { acquireLock, create, get, listAll, nowIso, Q, update } from "./appwrite";
import type { FixtureRow } from "./betting";
import { sameTeam } from "./freefeed";
import { pushToUser } from "./push";
import { lagosToday, scoresOn, type ScoreMatch } from "./scores";

/**
 * Live match alerts on members' phones: "Kick-off" when a match they have an open bet on (or tapped "Remind me" for) starts,
 * and "GOAL!" with the new score every time the score changes. Scores are the Live Scores data (already fetched every 30
 * seconds), so this costs no extra API calls. Runs with the live round (page activity), at most every 40 seconds across all
 * servers; the last score seen of each match is kept in the settings row "matchAlertState", so every event is sent once.
 * The first run of a day only records the scores (nothing is sent for goals that happened before it).
 */
const STATE = "matchAlertState";
const EVERY_MS = 40_000;
type Seen = Record<string, string>; // score-app match id → "status|home-away"

/** Members who should hear about a match: open bets on any of its fixtures, plus followers. */
async function audience(fixtureIds: string[]): Promise<string[]> {
  if (!fixtureIds.length) return [];
  const [legs, follows] = await Promise.all([
    listAll<{ user_id: string }>("bet_legs", [Q.equal("fixture_id", fixtureIds), Q.equal("status", "open"), Q.limit(5000)]).catch(() => []),
    listAll<{ user_id: string }>("match_follows", [Q.equal("fixture_id", fixtureIds), Q.limit(2000)]).catch(() => []),
  ]);
  return [...new Set([...legs, ...follows].map((r) => r.user_id))];
}

const key = (m: ScoreMatch) => `${m.status}|${m.score ? `${m.score.home}-${m.score.away}` : ""}`;
const goalsOf = (v: string | undefined) => {
  const s = v?.split("|")[1];
  if (!s) return null;
  const [h, a] = s.split("-").map(Number);
  return { h: h ?? 0, a: a ?? 0 };
};

export async function sendMatchAlerts(now = Date.now()): Promise<number> {
  const row = await get<{ value: string; updated_at: string }>("settings", STATE).catch(() => null);
  if (row && now - Date.parse(row.updated_at) < EVERY_MS) return 0;
  let release: () => Promise<void>;
  try {
    release = await acquireLock("matchalerts", 0);
  } catch {
    return 0;
  }
  try {
    const day = lagosToday(now);
    const parsed = row ? (JSON.parse(row.value) as { day: string; seen: Seen }) : null;
    const before: Seen | null = parsed?.day === day ? parsed.seen : null;
    const scores = await scoresOn(day, now);
    // Finished or called-off matches can't raise new alerts, so only matches still to play or playing are kept (the row stays small).
    const seen: Seen = Object.fromEntries(scores.filter((m) => m.status !== "ft" && m.status !== "off").map((m) => [String(m.id), key(m)]));
    const save = { value: JSON.stringify({ day, seen }), updated_at: nowIso() };
    if (row) await update("settings", STATE, save);
    else await create("settings", STATE, { ...save, updated_by: null });
    if (!before) return 0; // first look today: record only

    const events: { m: ScoreMatch; kind: "kickoff" | "goal" }[] = [];
    for (const m of scores) {
      const was = before[String(m.id)];
      if (was === undefined || was === key(m)) continue;
      const wasStatus = was.split("|")[0];
      if (wasStatus === "upcoming" && (m.status === "live" || m.status === "ht")) events.push({ m, kind: "kickoff" });
      const g0 = goalsOf(was), g1 = m.score ? { h: m.score.home, a: m.score.away } : null;
      if (g1 && g1.h + g1.a > (g0 ? g0.h + g0.a : 0) && m.status !== "upcoming") events.push({ m, kind: "goal" });
    }
    if (!events.length) return 0;

    // Our own fixtures for those matches (kick-off within 3 hours, both teams agree on the short or full name).
    const fixtures = await listAll<FixtureRow>("fixtures", [Q.equal("status", ["open", "closed", "settled"]), Q.gt("starts_at", new Date(now - 4 * 3_600_000).toISOString()), Q.lt("starts_at", new Date(now + 3_600_000).toISOString()), Q.limit(1000)]);
    const same = (a: string, t: ScoreMatch["home"]) => Math.max(sameTeam(a, t.name), sameTeam(a, t.full)) >= 0.5;
    let sent = 0;
    for (const { m, kind } of events) {
      const ids = fixtures.filter((f) => Math.abs(Date.parse(f.starts_at) - Date.parse(m.kickoff)) < 3 * 3_600_000 && same(f.home, m.home) && same(f.away, m.away)).map((f) => f.$id);
      const users = await audience(ids);
      if (!users.length) continue;
      const score = m.score ? `${m.score.home}–${m.score.away}` : "0–0";
      const msg =
        kind === "kickoff"
          ? { title: `⚽ Kick-off: ${m.home.name} v ${m.away.name}`, body: "Your match has started. Follow it live in Live Scores.", url: `/dashboard/football/match/${m.id}` }
          : { title: `⚽ GOAL! ${m.home.name} ${score} ${m.away.name}`, body: `${m.minute ? `${m.minute} · ` : ""}Your match: tap to follow it live.`, url: `/dashboard/football/match/${m.id}` };
      for (const u of users) sent += await pushToUser(u, msg).catch(() => 0);
    }
    return sent;
  } finally {
    await release().catch(() => {});
  }
}
