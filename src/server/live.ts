/**
 * Automatic in-play betting for the leagues the free feed covers (live scores from football-data.org, about a minute behind TV).
 *
 * Every LIVE_SYNC_MS (nudged by page activity, see /api/pulse):
 *  - with "Live betting on every covered match" on (Admin → Settings), matches that kick off in a covered league get live betting;
 *  - for each live match: the live score is read, the match's pre-match expected goals are kept (from its prices at kick-off),
 *    and every market we can price is re-priced from the score and the clock (lib/liveodds.ts). Outcomes that are almost decided
 *    are suspended; markets we can't price live are suspended for the rest of the match;
 *  - at full time betting closes and the match settles straight away.
 * Safety: a live bet waits a few seconds and is refused if any price moved meanwhile (placeBet), and every goal moves the prices,
 * so a bet sent after a goal the site hasn't seen yet is refused once the score arrives within the wait. Live stakes have their
 * own, lower maximum (Settings → Betting limits).
 *
 * Leagues football-data.org's free plan doesn't cover get their live scores from ESPN's free scoreboard (espnlive.ts): those
 * matches go live only once ESPN shows them being played, close at full time and settle through the normal results feed.
 * A live match whose score can't be read this round has its odds suspended until the score is back.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { acquireLock, get, getMany, listAll, nowIso, op, Q, transact, update, type Row } from "./appwrite.ts";
import { openFixturesChanged, settleFixture, type FixtureRow, type SelectionRow } from "./betting.ts";
import { fdMatches, findFdMatch, freeFeedEnabled, liveCovered } from "./freefeed.ts";
import { fitGoals } from "../lib/builder.ts";
import { livePrices, matchMinute } from "../lib/liveodds.ts";
import { espnScoreboard, espnSlug, findEspnMatch, type EspnMatch } from "./espnlive.ts";

export const LIVE_SYNC_MS = 40_000;
const WINDOW_MS = 150 * 60_000;
type LiveFixture = FixtureRow & { pre_lh?: number | null; pre_la?: number | null; ext_id?: string | null };

/** Pre-match expected goals from a fixture's result (and 2.5 goals) prices. */
function preGoals(sels: SelectionRow[]): { lh: number; la: number } | null {
  const p = (k: string) => sels.find((s) => `${s.market}:${s.outcome}` === k)?.odds;
  const h = p("1x2:home"), d = p("1x2:draw"), a = p("1x2:away");
  if (!h || !d || !a) return null;
  const o = p("ou25:over"), u = p("ou25:under");
  return fitGoals({ home: h, draw: d, away: a }, o && u ? { over: o, under: u } : null);
}

/** Re-price one live match from its score and minute. Returns how many prices changed. */
export async function repriceLive(f: Row<LiveFixture>, score: { home: number; away: number }, minute: number): Promise<number> {
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id), Q.limit(500)]);
  let pre = f.pre_lh && f.pre_la ? { lh: f.pre_lh / 1000, la: f.pre_la / 1000 } : null;
  if (!pre) {
    pre = preGoals(sels);
    if (!pre) return 0;
    await update("fixtures", f.$id, { pre_lh: Math.round(pre.lh * 1000), pre_la: Math.round(pre.la * 1000) });
  }
  const prices = livePrices(pre, minute, score);
  const ops = [];
  for (const s of sels) {
    const k = `${s.market}:${s.outcome}`;
    const next = k in prices ? prices[k] : null;
    if (next === null || next === undefined) {
      if (s.status === "open") ops.push(op.update("selections", s.$id, { status: "suspended" }));
    } else if (s.odds !== next || s.status !== "open") ops.push(op.update("selections", s.$id, { odds: next, status: "open" }));
  }
  for (let i = 0; i < ops.length; i += 50) await transact(ops.slice(i, i + 50));
  if (ops.length) openFixturesChanged();
  return ops.length;
}

/** Stop taking bets on a live match whose score we can't read right now (re-opened by the next successful re-price). */
async function suspendAll(fixtureId: string): Promise<number> {
  const open = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId), Q.equal("status", "open"), Q.limit(500), Q.select([])]);
  const ops = open.map((s) => op.update("selections", s.$id, { status: "suspended" }));
  for (let i = 0; i < ops.length; i += 50) await transact(ops.slice(i, i + 50));
  return ops.length;
}

/** One live round. `autoLive`: switch live betting on for every match that starts in a covered league. */
export async function syncLive(opts: { autoLive: boolean; now?: number }): Promise<string> {
  const now = opts.now ?? Date.now();
  if (!freeFeedEnabled()) return "free feed off";
  const st = await get<{ value: string }>("settings", "liveSyncAt").catch(() => null);
  if (st && now - Date.parse(st.value) < LIVE_SYNC_MS) return "recent";
  let release: () => Promise<void>;
  try {
    release = await acquireLock("livesync", 0);
  } catch {
    return "busy";
  }
  try {
    const stamp = { value: new Date(now).toISOString(), updated_at: nowIso() };
    await transact([st ? op.update("settings", "liveSyncAt", stamp) : op.create("settings", "liveSyncAt", { ...stamp, updated_by: null })]).catch(() => {});
    const started = (await listAll<LiveFixture>("fixtures", [Q.equal("status", ["open", "closed"]), Q.lt("starts_at", new Date(now).toISOString()), Q.gt("starts_at", new Date(now - WINDOW_MS).toISOString()), Q.limit(300)]))
      .filter((f) => f.sport.toLowerCase() === "football" && (liveCovered(f.league) || espnSlug(f.league)));
    if (!started.length) return "no live matches";
    const fdLeague = (f: LiveFixture) => liveCovered(f.league);
    // ESPN scoreboards for the other leagues with a match on now (one call per league per day shown).
    const espn = new Map<string, EspnMatch[] | null>();
    for (const slug of new Set(started.filter((f) => !fdLeague(f)).map((f) => espnSlug(f.league)!))) espn.set(slug, await espnScoreboard(slug, now));
    const espnFor = (f: LiveFixture) => {
      const list = espn.get(espnSlug(f.league)!);
      return list ? findEspnMatch(f, list) : null;
    };
    if (opts.autoLive)
      for (const f of started)
        if (!f.in_play && f.status === "open") {
          // ESPN leagues go live only once ESPN shows the match being played (a late kick-off stays closed meanwhile).
          if (!fdLeague(f) && espnFor(f)?.state !== "in") continue;
          await update("fixtures", f.$id, { in_play: true });
          f.in_play = true;
        }
    const live = started.filter((f) => f.in_play);
    if (!live.length) return "no matches with live betting";
    const day = (t: number) => new Date(t).toISOString().slice(0, 10);
    const fd = live.some(fdLeague) ? await fdMatches(day(now - 86_400_000), day(now + 86_400_000)) : [];
    let repriced = 0, settled = 0, paused = 0, closed = 0;
    for (const f of live) {
      if (!fdLeague(f)) {
        if (f.status !== "open") continue;
        const e = espnFor(f);
        if (!e || e.state === "pre") {
          paused += (await suspendAll(f.$id)) ? 1 : 0;
          continue;
        }
        if (e.state === "post") {
          // Full time (or abandoned): stop taking bets. The result and payouts come from the normal results feed.
          await update("fixtures", f.$id, { live_home: e.hs, live_away: e.as, live_note: "FT", status: "closed" });
          closed++;
          continue;
        }
        if (f.live_home !== e.hs || f.live_away !== e.as || f.live_note !== e.note) await update("fixtures", f.$id, { live_home: e.hs, live_away: e.as, live_note: e.note });
        repriced += (await repriceLive(f, { home: e.hs, away: e.as }, e.minute)) ? 1 : 0;
        continue;
      }
      const m = findFdMatch(f, fd);
      if (!m) {
        if (f.status === "open") paused += (await suspendAll(f.$id)) ? 1 : 0;
        continue;
      }
      const hs = m.score.fullTime.home ?? 0, as = m.score.fullTime.away ?? 0;
      if (m.status === "FINISHED") {
        // The half-time score too, so first-half markets (half-time result, first-half goals, HT/FT, half-time score) settle.
        const ht = m.score.halfTime?.home != null && m.score.halfTime.away != null ? { home: m.score.halfTime.home, away: m.score.halfTime.away } : null;
        const r = await settleFixture(f.$id, hs, as, undefined, ht, true);
        if (r.ok) settled++;
        continue;
      }
      if (!["IN_PLAY", "PAUSED", "LIVE"].includes(m.status)) continue;
      const clock = matchMinute(f.starts_at, now, m.status === "PAUSED");
      const changed = f.live_home !== hs || f.live_away !== as;
      if (changed || f.live_note !== clock.note || f.status !== "open")
        await update("fixtures", f.$id, { live_home: hs, live_away: as, live_note: clock.note, status: "open" });
      repriced += (await repriceLive(f, { home: hs, away: as }, clock.minute)) ? 1 : 0;
    }
    openFixturesChanged();
    return `${live.length} live · ${repriced} re-priced · ${settled} finished · ${closed} closed · ${paused} paused (no score)`;
  } finally {
    await release().catch(() => {});
  }
}

/** For a manual live score from Admin → Sportsbook: re-price at once (instead of pausing) when the match can be priced live. */
export async function repriceAfterManualScore(fixtureId: string, now = Date.now()): Promise<boolean> {
  const f = (await getMany<LiveFixture>("fixtures", [fixtureId])).get(fixtureId);
  if (!f || f.live_home == null || f.live_away == null) return false;
  const n = await repriceLive(f, { home: f.live_home, away: f.live_away }, matchMinute(f.starts_at, now).minute);
  if (n >= 0) await update("fixtures", fixtureId, { status: "open" });
  openFixturesChanged();
  return true;
}
