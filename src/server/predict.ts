/**
 * Predict & Win: a free weekly game. An admin picks 5–15 upcoming football matches and a prize; members predict the result
 * (1, X or 2) of each, free, and can change their picks until the first match kicks off. One point per correct result, worked
 * out from the results entered or imported for those matches. When every match is finished, an admin can pay the prize,
 * split equally between the top scorers, into their Reward wallets (once: the payment rows have fixed ids).
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, transact, update, withLock, type Op, type Row } from "./appwrite.ts";
import type { AuditFn, FixtureRow } from "./betting.ts";

export const MIN_MATCHES = 5;
export const MAX_MATCHES = 15;
export type Pick = "home" | "draw" | "away";
const PICKS: Pick[] = ["home", "draw", "away"];

type RoundRow = {
  title: string; prize: string; prize_amount: number | null; fixtures: string; closes_at: string; status: string;
  created_by: string | null; created_at: string; paid_at: string | null;
};
type EntryRow = { round_id: string; user_id: string; picks: string; created_at: string; updated_at: string };

const parseIds = (s: string): string[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
const parsePicks = (s: string): Record<string, Pick> => {
  try {
    const v = JSON.parse(s) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v).filter(([, p]) => PICKS.includes(p as Pick))) as Record<string, Pick>;
  } catch {
    return {};
  }
};
const entryId = (roundId: string, userId: string) => `pe${roundId}${userId}`.slice(0, 80);
const result = (f: FixtureRow): Pick | null =>
  f.status !== "settled" || f.home_score == null || f.away_score == null ? null : f.home_score > f.away_score ? "home" : f.home_score < f.away_score ? "away" : "draw";

export type RoundView = {
  id: string; title: string; prize: string; prizeAmount: number | null; closesAt: string; status: "open" | "closed" | "finished" | "paid" | "cancelled";
  /** True until the first match kicks off: picks can still be made or changed. */
  editable: boolean;
  matches: { id: string; home: string; away: string; league: string; startsAt: string; result: Pick | null; void: boolean; score: string | null }[];
  entries: number;
};
export type LeaderRow = { userId: string; name: string; score: number; correct: number; decided: number };

async function view(r: Row<RoundRow>, now = Date.now()): Promise<RoundView> {
  const ids = parseIds(r.fixtures);
  const fx = await getMany<FixtureRow>("fixtures", ids);
  const matches = ids.flatMap((id) => {
    const f = fx.get(id);
    return f ? [{ id, home: f.home, away: f.away, league: f.league, startsAt: f.starts_at, result: result(f), void: f.status === "void", score: f.status === "settled" ? `${f.home_score}–${f.away_score}` : null }] : [];
  });
  const finished = matches.length > 0 && matches.every((m) => m.result || m.void);
  // Locked from the first kick-off, using the matches' current times (a kick-off can be moved after the round starts).
  const editable = r.status === "open" && new Date(r.closes_at).getTime() > now && matches.every((m) => new Date(m.startsAt).getTime() > now);
  const status: RoundView["status"] = r.status === "cancelled" ? "cancelled" : r.paid_at ? "paid" : finished ? "finished" : editable ? "open" : "closed";
  const entries = Number((await list("predict_entries", [Q.equal("round_id", r.$id), Q.limit(1)])).total ?? 0);
  return { id: r.$id, title: r.title, prize: r.prize, prizeAmount: r.prize_amount, closesAt: r.closes_at, status, editable, matches, entries };
}

/** The round members see: the newest one that isn't cancelled. */
export async function currentRound(): Promise<RoundView | null> {
  const { rows } = await list<RoundRow>("predict_rounds", [Q.notEqual("status", "cancelled"), Q.desc("created_at"), Q.limit(1)]);
  return rows[0] ? view(rows[0]) : null;
}

export async function listRounds(limit = 10): Promise<RoundView[]> {
  const { rows } = await list<RoundRow>("predict_rounds", [Q.desc("created_at"), Q.limit(limit)]);
  return Promise.all(rows.map((r) => view(r)));
}

export async function getRound(id: string): Promise<RoundView | null> {
  const r = await get<RoundRow>("predict_rounds", id);
  return r ? view(r) : null;
}

export async function myPicks(roundId: string, userId: string): Promise<Record<string, Pick>> {
  const e = await get<EntryRow>("predict_entries", entryId(roundId, userId));
  return e ? parsePicks(e.picks) : {};
}

/** Everyone's score in a round, best first. Names are first name and initial only. */
export async function leaderboard(round: RoundView, limit = 50): Promise<LeaderRow[]> {
  const entries = await listAll<EntryRow>("predict_entries", [Q.equal("round_id", round.id)]);
  if (!entries.length) return [];
  const users = await getMany<{ name: string }>("users", entries.map((e) => e.user_id));
  const decided = round.matches.filter((m) => m.result);
  const rows = entries.map((e) => {
    const picks = parsePicks(e.picks);
    const correct = decided.filter((m) => picks[m.id] === m.result).length;
    const parts = (users.get(e.user_id)?.name ?? "Member").trim().split(/\s+/);
    return { userId: e.user_id, name: parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!, score: correct, correct, decided: decided.length, at: e.updated_at };
  });
  // Ties: whoever locked in their final picks first ranks higher on the board (prizes are still split equally).
  return rows.sort((a, b) => b.score - a.score || a.at.localeCompare(b.at)).slice(0, limit).map((r) => ({ userId: r.userId, name: r.name, score: r.score, correct: r.correct, decided: r.decided }));
}

export type PredictResult = { ok: true; message: string } | { ok: false; error: string };

/** Save (or change) a member's picks. Every match must be picked, and only before the first kick-off. */
export async function savePicks(roundId: string, userId: string, picks: Record<string, string>): Promise<PredictResult> {
  const r = await get<RoundRow>("predict_rounds", roundId);
  if (!r || r.status !== "open") return { ok: false, error: "This round isn't open." };
  const ids = parseIds(r.fixtures);
  const fx = await getMany<FixtureRow>("fixtures", ids);
  const now = Date.now();
  if (new Date(r.closes_at).getTime() <= now || [...fx.values()].some((f) => new Date(f.starts_at).getTime() <= now)) return { ok: false, error: "The first match has kicked off, so picks are locked." };
  const clean: Record<string, Pick> = {};
  for (const id of ids) {
    const p = picks[id];
    if (!PICKS.includes(p as Pick)) return { ok: false, error: "Pick 1, X or 2 for every match." };
    clean[id] = p as Pick;
  }
  const id = entryId(roundId, userId);
  const at = nowIso();
  const existing = await get("predict_entries", id);
  if (existing) await update("predict_entries", id, { picks: JSON.stringify(clean), updated_at: at });
  else {
    try {
      await create("predict_entries", id, { round_id: roundId, user_id: userId, picks: JSON.stringify(clean), created_at: at, updated_at: at });
    } catch (e) {
      if (!isConflict(e)) throw e;
      await update("predict_entries", id, { picks: JSON.stringify(clean), updated_at: at });
    }
  }
  return { ok: true, message: existing ? "Picks updated. You can change them until the first kick-off." : "You're in! You can change your picks until the first kick-off." };
}

/** Admin: start a round. Matches must be football, open and not yet started. Closes at the first kick-off. */
export async function createRound(input: { title: string; prize: string; prizeAmount: number | null; fixtureIds: string[] }, adminId: string, audit?: AuditFn): Promise<PredictResult> {
  const title = input.title.trim().replace(/\s+/g, " ");
  const prize = input.prize.trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 80) return { ok: false, error: "Give the round a title of 3 to 80 characters." };
  if (prize.length < 2 || prize.length > 120) return { ok: false, error: "Describe the prize (2 to 120 characters), for example ₦50,000 to the top scorer." };
  if (input.prizeAmount !== null && (!Number.isInteger(input.prizeAmount) || input.prizeAmount < 0 || input.prizeAmount > 100_000_000_00)) return { ok: false, error: "The prize amount must be a whole naira amount." };
  const ids = [...new Set(input.fixtureIds)];
  if (ids.length < MIN_MATCHES || ids.length > MAX_MATCHES) return { ok: false, error: `Choose ${MIN_MATCHES} to ${MAX_MATCHES} matches.` };
  const fx = await getMany<FixtureRow>("fixtures", ids);
  const now = Date.now();
  for (const id of ids) {
    const f = fx.get(id);
    if (!f) return { ok: false, error: "One of those matches no longer exists." };
    if (f.sport !== "Football") return { ok: false, error: `${f.home} v ${f.away} isn't football. Predict & Win uses football matches (1, X or 2).` };
    if (f.status !== "open" || new Date(f.starts_at).getTime() < now + 30 * 60_000) return { ok: false, error: `${f.home} v ${f.away} starts too soon or is closed. Choose matches at least 30 minutes away.` };
  }
  const open = await listAll<RoundRow>("predict_rounds", [Q.equal("status", "open")]);
  if (open.some((r) => new Date(r.closes_at).getTime() > now)) return { ok: false, error: "A round is still taking picks. Wait for it to close, or cancel it first." };
  const closes = new Date(Math.min(...ids.map((id) => new Date(fx.get(id)!.starts_at).getTime()))).toISOString();
  const id = newId();
  const a = audit?.(`started Predict & Win round "${title}" · ${ids.length} matches · prize ${prize}`, id);
  await transact([
    op.create("predict_rounds", id, { title, prize, prize_amount: input.prizeAmount, fixtures: JSON.stringify(ids), closes_at: closes, status: "open", created_by: adminId, created_at: nowIso(), paid_at: null }),
    ...(a ? [a] : []),
  ]);
  return { ok: true, message: `Round started. Picks close at the first kick-off.` };
}

export async function cancelRound(id: string, audit?: AuditFn): Promise<PredictResult> {
  const r = await get<RoundRow>("predict_rounds", id);
  if (!r) return { ok: false, error: "That round wasn't found." };
  if (r.paid_at) return { ok: false, error: "This round's prize was already paid." };
  const a = audit?.(`cancelled Predict & Win round "${r.title}"`, id);
  await transact([op.update("predict_rounds", id, { status: "cancelled" }), ...(a ? [a] : [])]);
  return { ok: true, message: "Round cancelled." };
}

/**
 * Pay the prize: every match finished, prize amount split equally between the top scorers (at least one correct pick),
 * into their Reward wallets, with a notification each. Fixed row ids, so a round can never be paid twice.
 */
export async function payPrize(id: string, audit?: AuditFn): Promise<PredictResult> {
  return withLock(`predict:${id}`, async (): Promise<PredictResult> => {
    const r = await get<RoundRow>("predict_rounds", id);
    if (!r) return { ok: false, error: "That round wasn't found." };
    if (r.paid_at) return { ok: false, error: "This prize was already paid." };
    if (r.status === "cancelled") return { ok: false, error: "This round was cancelled." };
    const v = await view(r);
    if (v.status !== "finished") return { ok: false, error: "Not every match has a result yet." };
    if (!r.prize_amount) return { ok: false, error: "This round has no prize amount to pay. The prize is described only; hand it over yourself." };
    const board = await leaderboard(v, 100_000);
    const best = board[0]?.score ?? 0;
    if (best < 1) return { ok: false, error: "Nobody got a result right, so there is no winner." };
    const winners = board.filter((b) => b.score === best);
    const each = Math.floor(r.prize_amount / winners.length);
    const at = nowIso();
    const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
    const ops: Op[] = [op.update("predict_rounds", id, { paid_at: at, status: "paid" })];
    for (const w of winners) {
      ops.push(
        op.create("ledger_entries", `pp${id}${w.userId}`.slice(0, 80), {
          user_id: w.userId, wallet: "reward", amount: each, kind: "predict_prize", status: "completed", ref: `PWN-${id.slice(0, 6).toUpperCase()}${w.userId.slice(0, 4).toUpperCase()}`,
          description: `Predict & Win prize · ${r.title}`.slice(0, 290), provider: null, created_at: at,
        }),
        op.create("notifications", newId(), {
          user_id: w.userId, title: "You won Predict & Win!", body: `You scored ${best}/${v.matches.filter((m) => m.result).length} in "${r.title}". ${naira(each)} was added to your Reward wallet.`, read_at: null, created_at: at,
        }),
      );
    }
    const a = audit?.(`paid Predict & Win "${r.title}": ${naira(each)} each to ${winners.length} winner${winners.length === 1 ? "" : "s"} (score ${best})`, id);
    if (a) ops.push(a);
    try {
      await transact(ops);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This prize was already paid." };
      throw e;
    }
    return { ok: true, message: `Paid ${naira(each)} to ${winners.length} winner${winners.length === 1 ? "" : "s"}.` };
  });
}

/** Football matches an admin can put in a round: open and at least 30 minutes from kick-off, soonest first. */
export async function eligibleMatches(): Promise<{ id: string; label: string; startsAt: string }[]> {
  const rows = await listAll<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.equal("sport", "Football"), Q.gt("starts_at", new Date(Date.now() + 30 * 60_000).toISOString()), Q.asc("starts_at")]);
  return rows.slice(0, 80).map((f) => ({ id: f.$id, label: `${f.home} v ${f.away} · ${f.league}`, startsAt: f.starts_at }));
}
