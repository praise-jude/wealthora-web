/**
 * Our own player and card markets for the big five football leagues (Premier League, La Liga, Serie A, Bundesliga, Ligue 1),
 * built on understat's free data (the same source as our xG, see xgfeed.ts):
 *  - prices: each player's season numbers (expected goals per game, cards per game) turned into this match's chances with the
 *    match's own expected goals (fitted to its odds):
 *      anytime goalscorer  P = 1 − e^(−λ·q), λ = his side's expected goals, q = his share of them in the games he plays
 *      to be booked        P = 1 − e^(−cards per game)
 *      total cards         Poisson with both sides' cards per game added up
 *    A player who doesn't play makes his pick void (stake back), as at every bookmaker, so prices assume he plays.
 *  - settlement: after the final whistle the match's event data (scorers, cards per player) settles every pick automatically;
 *    a match whose data never arrives has its player and card picks voided after 3 days. Nothing is ever entered by hand.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, listAll, nowIso, op, Q, transact, update } from "./appwrite.ts";
import { openFixturesChanged, settleEventLegs, type FixtureRow, type SelectionRow } from "./betting.ts";
import { sameTeam, FREE_LEAGUES, PAID_NAMES } from "./freefeed.ts";
import { XG_LEAGUES } from "./xgfeed.ts";
import { fitGoals, type EventModel } from "../lib/builder.ts";
import { rememberPlayers, selectionId, type LegResult } from "../lib/betting.ts";

const URL_BASE = (process.env.UNDERSTAT_URL || "https://understat.com").replace(/\/$/, "");
const HEADERS = { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" };
const HOUR = 3_600_000;
const GS_MARGIN = 0.25, BK_MARGIN = 0.25, CD_MARGIN = 0.08;
const CARD_LINES = [2.5, 3.5, 4.5, 5.5];

type UsPlayer = { id: string; player_name: string; team_title: string; games: string; time: string; goals: string; xG: string; yellow_cards: string; red_cards: string };
type UsMatch = { id: string; isResult: boolean; h: { title: string }; a: { title: string }; datetime: string };
type League = { at: string; players: UsPlayer[]; matches: UsMatch[] };

/** understat's season (it starts in August: October 2026 is the 2026 season). */
const seasonOf = (t: number) => (new Date(t).getUTCMonth() >= 6 ? new Date(t).getUTCFullYear() : new Date(t).getUTCFullYear() - 1);
/** Our league name → understat slug (only the big five). */
export function usSlug(league: string): string | null {
  const lg = FREE_LEAGUES.find((l) => l.name === league || PAID_NAMES[l.fd]?.includes(league));
  return lg ? (XG_LEAGUES[lg.fd] ?? null) : null;
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${URL_BASE}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(25_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** A league's players and matches, kept in the settings table and refreshed when older than `maxAge`. */
async function league(slug: string, now: number, maxAge = 12 * HOUR): Promise<League | null> {
  const row = await get<{ value: string }>("settings", `us_${slug}`).catch(() => null);
  let cached: League | null = null;
  try {
    cached = row ? (JSON.parse(row.value) as League) : null;
  } catch {}
  if (cached && now - Date.parse(cached.at) < maxAge) return cached;
  const d = await fetchJson<{ players?: UsPlayer[]; dates?: UsMatch[] }>(`/getLeagueData/${slug}/${seasonOf(now)}`);
  if (!d?.players || !d.dates) return cached;
  const fresh: League = {
    at: new Date(now).toISOString(),
    players: d.players.map((p) => ({ id: p.id, player_name: p.player_name, team_title: p.team_title, games: p.games, time: p.time, goals: p.goals, xG: p.xG, yellow_cards: p.yellow_cards, red_cards: p.red_cards })),
    matches: d.dates.map((m) => ({ id: m.id, isResult: Boolean(m.isResult), h: { title: m.h.title }, a: { title: m.a.title }, datetime: m.datetime })),
  };
  const value = JSON.stringify(fresh);
  if (row) await update("settings", `us_${slug}`, { value, updated_at: nowIso() }).catch(() => {});
  else await create("settings", `us_${slug}`, { value, updated_by: null, updated_at: nowIso() }).catch(() => {});
  return fresh;
}

/** understat's team name for one of ours (players list "team_title"; a player who moved has "A,B"). */
function teamOf(lg: League, name: string): string | null {
  const titles = new Set(lg.players.flatMap((p) => p.team_title.split(",")));
  let best: [number, string] | null = null;
  for (const t of titles) {
    const s = sameTeam(name, t);
    if (s >= 0.6 && (!best || s > best[0])) best = [s, t];
  }
  return best?.[1] ?? null;
}

type Priced = { prices: Record<string, number>; model: EventModel; names: Record<string, string> };

/** Player and card prices for one match from the league data and the match's own expected goals. */
export function pricePlayers(lg: League, home: string, away: string, goals: { lh: number; la: number }): Priced | null {
  const th = teamOf(lg, home), ta = teamOf(lg, away);
  if (!th || !ta || th === ta) return null;
  const out: Priced = { prices: {}, model: { gs: {}, bk: {}, cards: 0 }, names: {} };
  let cards = 0;
  for (const [side, team, lambda] of [["h", th, goals.lh], ["a", ta, goals.la]] as const) {
    // Only his current team's numbers (understat lists a player who moved under "Old,New" with season totals; skip those).
    const squad = lg.players.filter((p) => p.team_title === team && Number(p.games) >= 3 && Number(p.time) >= 200);
    if (squad.length < 8) return null;
    const teamGames = Math.max(...squad.map((p) => Number(p.games)));
    const teamXg = squad.reduce((a, p) => a + Number(p.xG), 0);
    if (!(teamXg > 0)) return null;
    cards += squad.reduce((a, p) => a + Number(p.yellow_cards) + Number(p.red_cards), 0) / teamGames;
    // Goalscorers: share of the side's goals in the games he plays.
    const scorers = squad
      .map((p) => ({ p, q: Math.min(0.5, Number(p.xG) / Number(p.games) / (teamXg / teamGames)) }))
      .map((x) => ({ ...x, P: 1 - Math.exp(-lambda * x.q) }))
      .filter((x) => x.P >= 0.06)
      .sort((a, b) => b.P - a.P)
      .slice(0, 10);
    for (const { p, q, P } of scorers) {
      out.prices[`gs:${p.id}`] = Math.max(101, Math.min(5_000, Math.floor(100 / (P * (1 + GS_MARGIN)))));
      out.model.gs[p.id] = { side, q };
      out.names[p.id] = p.player_name;
    }
    // Bookings.
    const booked = squad
      .map((p) => ({ p, P: 1 - Math.exp(-(Number(p.yellow_cards) + Number(p.red_cards)) / Number(p.games)) }))
      .filter((x) => x.P >= 0.08)
      .sort((a, b) => b.P - a.P)
      .slice(0, 6);
    for (const { p, P } of booked) {
      out.prices[`bk:${p.id}`] = Math.max(101, Math.min(5_000, Math.floor(100 / (P * (1 + BK_MARGIN)))));
      out.model.bk[p.id] = P;
      out.names[p.id] = p.player_name;
    }
  }
  out.model.cards = cards;
  // Total cards lines (Poisson).
  for (const line of CARD_LINES) {
    let under = 0, term = Math.exp(-cards);
    for (let k = 0; k <= Math.floor(line); k++) {
      under += term;
      term *= cards / (k + 1);
    }
    if (under < 0.06 || under > 0.94) continue;
    const key = `cd${Math.round(line * 10)}`;
    out.prices[`${key}:over`] = Math.max(101, Math.floor(100 / ((1 - under) * (1 + CD_MARGIN))));
    out.prices[`${key}:under`] = Math.max(101, Math.floor(100 / (under * (1 + CD_MARGIN))));
  }
  return out;
}

/** The player and card model of a match (for Bet Builder prices), or null. */
export async function eventModel(fixtureId: string): Promise<EventModel | null> {
  const row = await get<{ model: string }>("event_models", fixtureId).catch(() => null);
  try {
    return row ? (JSON.parse(row.model) as EventModel) : null;
  } catch {
    return null;
  }
}

/** Player names (id → name) into the label helper, for the ids given. */
export async function loadPlayerNames(ids: string[]): Promise<Record<string, string>> {
  const want = [...new Set(ids)].filter((x) => /^\d{1,10}$/.test(x));
  if (!want.length) return {};
  const rows = await getMany<{ name: string }>("players", want.map((x) => `us${x}`));
  const names = Object.fromEntries(want.flatMap((id) => (rows.get(`us${id}`) ? [[id, rows.get(`us${id}`)!.name]] : [])));
  rememberPlayers(names);
  return names;
}

/**
 * Add player and card markets to big-five football matches kicking off 15 minutes to 48 hours from now (once per match).
 * Returns how many matches got them.
 */
export async function addPlayerMarkets(now = Date.now(), onlyId?: string): Promise<number> {
  const fx = (
    await listAll<FixtureRow>("fixtures", [
      ...(onlyId ? [Q.equal("$id", onlyId)] : []),
      Q.equal("status", "open"), Q.equal("sport", "Football"), Q.gt("starts_at", new Date(now + 15 * 60_000).toISOString()), Q.lt("starts_at", new Date(now + 48 * HOUR).toISOString()), Q.limit(300),
    ])
  ).filter((f) => usSlug(f.league));
  if (!fx.length) return 0;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fx.map((f) => f.$id)), Q.limit(50_000)]);
  let n = 0;
  for (const f of fx) {
    const mine = sels.filter((s) => s.fixture_id === f.$id);
    if (mine.some((s) => s.market === "gs")) continue;
    const odds = Object.fromEntries(mine.filter((s) => s.status === "open").map((s) => [`${s.market}:${s.outcome}`, s.odds]));
    if (!odds["1x2:home"] || !odds["1x2:draw"] || !odds["1x2:away"]) continue;
    const lg = await league(usSlug(f.league)!, now);
    if (!lg) continue;
    const goals = fitGoals({ home: odds["1x2:home"]!, draw: odds["1x2:draw"]!, away: odds["1x2:away"]! }, odds["ou25:over"] && odds["ou25:under"] ? { over: odds["ou25:over"]!, under: odds["ou25:under"]! } : null);
    const priced = pricePlayers(lg, f.home, f.away, goals);
    if (!priced || !Object.keys(priced.model.gs).length) continue;
    for (const [id, name] of Object.entries(priced.names)) {
      const rid = `us${id}`;
      if (!(await get("players", rid).catch(() => null))) await create("players", rid, { name: name.slice(0, 80), league: usSlug(f.league)!, updated_at: nowIso() }).catch(() => {});
    }
    try {
      await transact([
        op.create("event_models", f.$id, { model: JSON.stringify(priced.model), created_at: nowIso() }),
        ...Object.entries(priced.prices).map(([k, v]) => {
          const [market, outcome] = k.split(":") as [string, string];
          return op.create("selections", selectionId(f.$id, market, outcome), { fixture_id: f.$id, market, outcome, odds: v, status: "open" });
        }),
      ]);
      n++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  if (n) openFixturesChanged();
  return n;
}

type Roster = { player_id: string; time: string; yellow_card: string; red_card: string };
type Shot = { player_id: string; result: string };

/**
 * Settle player and card picks of finished matches from understat's event data (at most `max` matches per run, paced).
 * Matches with no data 3 days after they were settled have those picks voided. Returns how many matches were settled.
 */
export async function settlePlayerMarkets(now = Date.now(), max = 5): Promise<number> {
  const open = await listAll<SelectionRow>("selections", [Q.equal("status", "open"), Q.equal("market", ["gs", "bk", ...CARD_LINES.map((l) => `cd${Math.round(l * 10)}`)]), Q.limit(20_000)]);
  const ids = [...new Set(open.map((s) => s.fixture_id))];
  if (!ids.length) return 0;
  const fx = [...(await getMany<FixtureRow>("fixtures", ids)).values()].filter((f) => f.status === "settled" || f.status === "void");
  let done = 0, calls = 0;
  for (const f of fx) {
    if (calls >= max) break;
    if (f.status === "void") {
      await settleEventLegs(f.$id, () => "void");
      continue;
    }
    const slug = usSlug(f.league);
    const late = now - Date.parse(f.settled_at ?? f.starts_at) > 3 * 86_400_000;
    let decide: ((market: string, outcome: string) => LegResult) | null = null;
    if (slug) {
      const ko = Date.parse(f.starts_at);
      const find = (lg: League | null) => lg?.matches.find((x) => x.isResult && sameTeam(f.home, x.h.title) >= 0.6 && sameTeam(f.away, x.a.title) >= 0.6 && Math.abs(Date.parse(`${x.datetime.replace(" ", "T")}Z`) - ko) < 12 * HOUR);
      // The stored copy may be from before the final whistle: look again (at most every 15 minutes) when it isn't in yet.
      const m = find(await league(slug, now, HOUR)) ?? find(await league(slug, now, 15 * 60_000));
      if (m) {
        calls++;
        const d = await fetchJson<{ rosters?: { h: Record<string, Roster>; a: Record<string, Roster> }; shots?: { h: Shot[]; a: Shot[] } }>(`/getMatchData/${m.id}`);
        if (d?.rosters && d.shots) {
          const roster = [...Object.values(d.rosters.h), ...Object.values(d.rosters.a)];
          const played = new Set(roster.filter((r) => Number(r.time) > 0).map((r) => r.player_id));
          const booked = new Set(roster.filter((r) => Number(r.yellow_card) + Number(r.red_card) > 0).map((r) => r.player_id));
          // Own goals don't count for the scorer.
          const scored = new Set([...d.shots.h, ...d.shots.a].filter((s) => s.result === "Goal").map((s) => s.player_id));
          const cards = roster.reduce((a, r) => a + Number(r.yellow_card) + Number(r.red_card), 0);
          decide = (market, outcome) => {
            if (market === "gs") return !played.has(outcome) ? "void" : scored.has(outcome) ? "won" : "lost";
            if (market === "bk") return !played.has(outcome) ? "void" : booked.has(outcome) ? "won" : "lost";
            const line = Number(market.slice(2)) / 10;
            return (cards > line ? "over" : "under") === outcome ? "won" : "lost";
          };
        }
      }
    }
    if (!decide && late) decide = () => "void";
    if (!decide) continue;
    await settleEventLegs(f.$id, decide);
    done++;
  }
  return done;
}
