/**
 * Predict & Win: a free weekly game. An admin picks 5–15 upcoming football matches and a prize; members predict the result
 * (1, X or 2) of each, free, and can change their picks until the first match kicks off. One point per correct result, worked
 * out from the results imported for those matches. When every match is finished the prize is paid automatically (runAutoJackpot),
 * split equally between the top scorers, into their Reward wallets (once: the payment rows have fixed ids).
 *
 * Jackpot pools: a round can instead charge an entry fee, taken once with a member's first picks (fixed ledger id). The pool is
 * every fee less the house cut, or the guaranteed amount if that is more, split between the top scorers into their Funding wallets.
 * Jackpot rounds are real money only (they can be started only while Real-money betting is on). Cancelling one refunds every fee, once.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { create, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, update, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, isDemoFixture, type AuditFn, type FixtureRow } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { grantAirtime } from "./airtime.ts";
import { sql } from "./sql.ts";

export const MIN_MATCHES = 5;
export const MAX_MATCHES = 15;
export type Pick = "home" | "draw" | "away";
const PICKS: Pick[] = ["home", "draw", "away"];

type RoundRow = {
  title: string; prize: string; prize_amount: number | null; fixtures: string; closes_at: string; status: string; prize_type?: string | null; sponsor?: string | null;
  created_by: string | null; created_at: string; paid_at: string | null;
  entry_fee: number | null; house_pct: number | null; guarantee: number | null; wallet: string | null;
};
type EntryRow = { round_id: string; user_id: string; picks: string; created_at: string; updated_at: string; paid: number | null };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
/** Fees collected in a round. */
async function feesIn(roundId: string): Promise<number> {
  const r = await sql<{ n: number }>(`SELECT COALESCE(SUM(paid), 0)::bigint AS n FROM ${tableName("predict_entries")} WHERE round_id = $1`, [roundId]);
  return Number(r.rows[0]?.n ?? 0);
}
/** What the winners share: a jackpot round's pool (fees less the house cut, at least the guarantee), else the fixed prize. */
const poolOf = (r: RoundRow, fees: number): number =>
  r.entry_fee ? Math.max(r.guarantee ?? 0, Math.floor((fees * (100 - (r.house_pct ?? 0))) / 100)) : (r.prize_amount ?? 0);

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
  /** Jackpot rounds: the fee to enter (kobo), 0 for free rounds. */
  entryFee: number;
  /** What the winners share now (kobo): the jackpot pool, or the fixed prize. */
  pool: number;
  guarantee: number;
  housePct: number;
  /** Free round paid as airtime, and its sponsor. */
  airtime: boolean;
  sponsor: string | null;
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
  const fees = r.entry_fee ? await feesIn(r.$id) : 0;
  return {
    id: r.$id, title: r.title, prize: r.prize, prizeAmount: r.prize_amount, closesAt: r.closes_at, status, editable, matches, entries,
    entryFee: r.entry_fee ?? 0, pool: poolOf(r, fees), guarantee: r.guarantee ?? 0, housePct: r.house_pct ?? 0, airtime: r.prize_type === "airtime", sponsor: r.sponsor ?? null,
  };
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

/**
 * Save (or change) a member's picks. Every match must be picked, and only before the first kick-off. In a jackpot round the entry
 * fee is taken with the first picks, in the same transaction as the entry (fixed ids: never charged twice).
 */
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
  const updated: PredictResult = { ok: true, message: "Picks updated. You can change them until the first kick-off." };
  if (await get("predict_entries", id)) {
    await update("predict_entries", id, { picks: JSON.stringify(clean), updated_at: at });
    return updated;
  }
  const entry = { round_id: roundId, user_id: userId, picks: JSON.stringify(clean), created_at: at, updated_at: at };
  const fee = r.entry_fee ?? 0;
  if (fee <= 0) {
    try {
      await create("predict_entries", id, { ...entry, paid: 0 });
    } catch (e) {
      if (!isConflict(e)) throw e;
      await update("predict_entries", id, { picks: JSON.stringify(clean), updated_at: at });
      return updated;
    }
    return { ok: true, message: "You're in! You can change your picks until the first kick-off." };
  }

  const blocked = await rgBetBlock(userId, "real", fee, false);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<PredictResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < fee) return { ok: false, error: `The entry fee is ${naira(fee)} and your wallet has ${naira(balance)}. Add funds first.` };
    const ref = `JPE-${roundId.slice(0, 5).toUpperCase()}${userId.slice(0, 4).toUpperCase()}`;
    const what = `Jackpot entry · ${r.title}`.slice(0, 290);
    const feeRow = `je${roundId}${userId}`.slice(0, 80);
    try {
      await transact([
        op.create("predict_entries", id, { ...entry, paid: fee }),
        op.create("ledger_entries", feeRow, { user_id: userId, wallet: "funding", amount: -fee, kind: "jackpot_entry", status: "completed", ref, description: what, provider: "predict", created_at: at }),
      ]);
    } catch (e) {
      if (!isConflict(e)) throw e;
      await update("predict_entries", id, { picks: JSON.stringify(clean), updated_at: at });
      return updated;
    }
    return { ok: true, message: `You're in! ${naira(fee)} entry paid. You can change your picks free until the first kick-off.` };
  });
}

/** Admin: start a round. Matches must be football, open and not yet started. Closes at the first kick-off. */
export async function createRound(
  input: { title: string; prize: string; prizeAmount: number | null; fixtureIds: string[]; entryFee?: number; housePct?: number; guarantee?: number; realMoney?: boolean; airtime?: boolean; sponsor?: string },
  adminId: string,
  audit?: AuditFn,
): Promise<PredictResult> {
  const entryFee = input.entryFee ?? 0, housePct = input.housePct ?? 0, guarantee = input.guarantee ?? 0;
  if (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > 1_000_000_00 || (entryFee > 0 && entryFee < 50_00)) return { ok: false, error: "The entry fee must be 0 (free) or between ₦50 and ₦1,000,000." };
  if (!Number.isInteger(housePct) || housePct < 0 || housePct > 50) return { ok: false, error: "The house cut must be 0 to 50%." };
  if (!Number.isInteger(guarantee) || guarantee < 0 || guarantee > 100_000_000_00) return { ok: false, error: "The guaranteed pool must be a whole naira amount." };
  if (entryFee > 0 && !input.realMoney) return { ok: false, error: "Jackpot rounds use real money. Switch on Real-money betting in Admin → Settings first." };
  const title = input.title.trim().replace(/\s+/g, " ");
  const prize = input.prize.trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 80) return { ok: false, error: "Give the round a title of 3 to 80 characters." };
  if (prize.length < 2 || prize.length > 120) return { ok: false, error: "Describe the prize (2 to 120 characters), for example ₦50,000 to the top scorer." };
  if (input.prizeAmount !== null && (!Number.isInteger(input.prizeAmount) || input.prizeAmount < 0 || input.prizeAmount > 100_000_000_00)) return { ok: false, error: "The prize amount must be a whole naira amount." };
  const sponsor = (input.sponsor ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  if (input.airtime && entryFee > 0) return { ok: false, error: "Airtime prizes are for free rounds only." };
  if (input.airtime && (!input.prizeAmount || input.prizeAmount < 5_000)) return { ok: false, error: "Give the airtime amount to pay the winners (₦50 or more)." };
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
  const a = audit?.(
    `started Predict & Win round "${title}" · ${ids.length} matches · ${entryFee > 0 ? `jackpot: entry ${naira(entryFee)}, house ${housePct}%, guaranteed ${naira(guarantee)}` : `prize ${prize}`}`,
    id,
  );
  await transact([
    op.create("predict_rounds", id, {
      title, prize, prize_amount: entryFee > 0 ? null : input.prizeAmount, fixtures: JSON.stringify(ids), closes_at: closes, status: "open", created_by: adminId, created_at: nowIso(), paid_at: null,
      entry_fee: entryFee, house_pct: housePct, guarantee, wallet: entryFee > 0 ? "real" : null, prize_type: input.airtime ? "airtime" : null, sponsor: sponsor || null,
    }),
    ...(a ? [a] : []),
  ]);
  return { ok: true, message: `Round started. Picks close at the first kick-off.` };
}

/** Cancel a round. In a jackpot round every entry fee goes back, once (fixed ids), in the same transaction. */
export async function cancelRound(id: string, audit?: AuditFn): Promise<PredictResult> {
  return withLock(`predict:${id}`, async (): Promise<PredictResult> => {
    const r = await get<RoundRow>("predict_rounds", id);
    if (!r) return { ok: false, error: "That round wasn't found." };
    if (r.paid_at) return { ok: false, error: "This round's prize was already paid." };
    if (r.status === "cancelled") return { ok: false, error: "This round is already cancelled." };
    const paid = r.entry_fee ? (await listAll<EntryRow>("predict_entries", [Q.equal("round_id", id)])).filter((e) => (e.paid ?? 0) > 0) : [];
    const at = nowIso();
    const ops: Op[] = [op.update("predict_rounds", id, { status: "cancelled" })];
    for (const e of paid) {
      const amount = e.paid ?? 0;
      const what = `Jackpot entry refunded · ${r.title}`.slice(0, 290);
      const ref = `JPR-${id.slice(0, 5).toUpperCase()}${e.user_id.slice(0, 4).toUpperCase()}`;
      const rowId = `jr${id}${e.user_id}`.slice(0, 80);
      ops.push(
        op.create("ledger_entries", rowId, { user_id: e.user_id, wallet: "funding", amount, kind: "jackpot_refund", status: "completed", ref, description: what, provider: "predict", created_at: at }),
        op.create("notifications", newId(), { user_id: e.user_id, title: "Jackpot round cancelled", body: `"${r.title}" was cancelled, so your ${naira(amount)} entry fee is back in your wallet.`, read_at: null, created_at: at }),
      );
    }
    const a = audit?.(`cancelled Predict & Win round "${r.title}"${paid.length ? ` · refunded ${paid.length} entry fee${paid.length === 1 ? "" : "s"}` : ""}`, id);
    if (a) ops.push(a);
    await transact(ops);
    return { ok: true, message: paid.length ? `Round cancelled. ${paid.length} entry fee${paid.length === 1 ? "" : "s"} refunded.` : "Round cancelled." };
  });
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
    const jackpot = (r.entry_fee ?? 0) > 0;
    const pool = poolOf(r, jackpot ? await feesIn(id) : 0);
    if (!pool) return { ok: false, error: jackpot ? "The pool is empty: nobody entered and there is no guarantee." : "This round has no prize amount to pay. The prize is described only; hand it over yourself." };
    const board = await leaderboard(v, 100_000);
    const best = board[0]?.score ?? 0;
    if (best < 1) return { ok: false, error: "Nobody got a result right, so there is no winner." };
    const winners = board.filter((b) => b.score === best);
    const each = Math.floor(pool / winners.length);
    const at = nowIso();
    if (r.prize_type === "airtime") {
      // Airtime prize: each winner gets an airtime reward to claim (fixed ids, so a retry never gives twice), then the round is marked paid.
      if (each < 5_000) return { ok: false, error: `${winners.length} winners share it, so each would get under ₦50 of airtime. Raise the prize or pay it by hand.` };
      const share = Math.min(each, 5_000_000);
      for (const w of winners) await grantAirtime(`arP${id}${w.userId}`, w.userId, share, `Predict & Win: you won "${r.title}"${r.sponsor ? ` (sponsored by ${r.sponsor})` : ""}`);
      const a = audit?.(`paid Predict & Win "${r.title}" as airtime: ${naira(share)} each to ${winners.length} winner${winners.length === 1 ? "" : "s"} (score ${best})`, id);
      await transact([op.update("predict_rounds", id, { paid_at: at, status: "paid" }), ...(a ? [a] : [])]);
      return { ok: true, message: `${naira(share)} airtime given to ${winners.length} winner${winners.length === 1 ? "" : "s"}. They claim it under Rewards.` };
    }
    const where = jackpot ? "wallet" : "Reward wallet";
    const ops: Op[] = [op.update("predict_rounds", id, { paid_at: at, status: "paid" })];
    for (const w of winners) {
      const rowId = `pp${id}${w.userId}`.slice(0, 80);
      const ref = `PWN-${id.slice(0, 6).toUpperCase()}${w.userId.slice(0, 4).toUpperCase()}`;
      const what = `${jackpot ? "Jackpot" : "Predict & Win prize"} · ${r.title}`.slice(0, 290);
      ops.push(
        op.create("ledger_entries", rowId, {
          user_id: w.userId, wallet: jackpot ? "funding" : "reward", amount: each, kind: jackpot ? "jackpot_win" : "predict_prize", status: "completed", ref,
          description: what, provider: jackpot ? "predict" : null, created_at: at,
        }),
        op.create("notifications", newId(), {
          user_id: w.userId, title: "You won Predict & Win!", body: `You scored ${best}/${v.matches.filter((m) => m.result).length} in "${r.title}". ${naira(each)} was added to your ${where}.`, read_at: null, created_at: at,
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
  return rows.filter((f) => !isDemoFixture(f)).slice(0, 80).map((f) => ({ id: f.$id, label: `${f.home} v ${f.away} · ${f.league}`, startsAt: f.starts_at }));
}

/** created_by of the rounds the site starts by itself. */
export const AUTO_BY = "auto";
/** Matches in an automatic jackpot round. */
const AUTO_MATCHES = 12;

/**
 * Jackpot rounds without anyone at the controls (runs with the housekeeping):
 *  1. Every round whose matches all have results is paid (top scorers share the pool, or the prize). A jackpot round where
 *     nobody got a result right, or nobody entered, is cancelled instead, so every entry fee goes back.
 *  2. When no round is taking picks and the automatic jackpot is on (an entry fee in Admin → Settings), a new round starts with
 *     the 12 soonest football matches kicking off 12 hours to 7 days from now. Picks close at the first kick-off.
 * Returns how many rounds were paid, refunded or started. Safe to repeat: payPrize / cancelRound never pay twice.
 */
export async function runAutoJackpot(cfg: { fee: number; housePct: number; guarantee: number; realMoney: boolean }, audit?: AuditFn, now = Date.now()): Promise<number> {
  let n = 0;
  const live = await listAll<RoundRow>("predict_rounds", [Q.equal("status", "open"), Q.limit(50)]);
  for (const r of live) {
    if (r.paid_at) continue;
    const v = await view(r, now);
    if (v.status !== "finished") continue;
    if (!r.entry_fee && !r.prize_amount) continue; // a described-only prize is handed over by the admin
    const paid = await payPrize(r.$id, audit);
    if (paid.ok) n++;
    else if (r.entry_fee && /Nobody got a result right|pool is empty/.test(paid.error)) {
      if ((await cancelRound(r.$id, audit)).ok) n++;
    }
  }
  if (cfg.fee <= 0 || !cfg.realMoney) return n;
  if (live.some((r) => !r.paid_at && new Date(r.closes_at).getTime() > now)) return n;
  const picks = (await eligibleMatches()).filter((m) => { const t = Date.parse(m.startsAt); return t > now + 12 * 3_600_000 && t < now + 7 * 86_400_000; }).slice(0, AUTO_MATCHES);
  if (picks.length < 10) return n;
  const first = new Date(Math.min(...picks.map((m) => Date.parse(m.startsAt))));
  const made = await createRound(
    {
      title: `Weekly Jackpot · ${first.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Lagos" })}`,
      prize: "Top scorers share the whole pool", prizeAmount: null, fixtureIds: picks.map((m) => m.id),
      entryFee: cfg.fee, housePct: cfg.housePct, guarantee: cfg.guarantee, realMoney: true,
    },
    AUTO_BY,
    audit,
  );
  return made.ok ? n + 1 : n;
}
