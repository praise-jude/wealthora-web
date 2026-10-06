/**
 * The sportsbook engine: demo balance, placing bets, settling and voiding fixtures.
 * Server actions call these after checking who is asking; nothing here trusts the browser.
 *
 * Plain TypeScript with explicit .ts imports (like appwrite.ts) so it runs inside Next.js and from Node scripts/tests.
 * Never import this from a client component.
 *
 * Money safety:
 *  - Stakes and winnings are rows in play_entries (demo money), written in ONE transaction with the bet they belong to.
 *  - A member's bets are serialised by a lock on their balance, so the same balance can't be spent twice.
 *  - A bet is paid by a row with a fixed id (bw + bet id), so it can never be paid twice, even if settlement is re-run.
 *  - Bets are only taken BEFORE kick-off and fixtures are only settled AFTER kick-off, so nobody can bet on a known result.
 *    The one exception is live (in-play) betting, which an admin switches on per fixture: those bets wait a few seconds and
 *    are re-checked against the latest odds, and entering a new live score pauses betting until the odds are updated.
 *  - A cash-out uses the same fixed payout id as a win, so a bet is paid out once: either cashed out or settled, never both.
 */
import { randomBytes } from "node:crypto";
import { create, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { sql } from "./sql.ts";
import {
  betOutcome, boostBps, cashOutValue, checkPrices, combinedOdds, DEFAULT_LIMITS, IN_PLAY_DELAY_MS, K, LIVE_WINDOW_MIN, mainMarket, MAX_LEGS, parseMarket, pickLabel, PLAY_GRANT, potentialFor,
  resolveOutcome, selectionId, type BetLimits, type HalfTime, type LegResult,
} from "../lib/betting.ts";
import { rgBetBlock } from "./rg.ts";

export type FixtureRow = {
  sport: string; league: string; home: string; away: string; starts_at: string; status: string;
  home_score: number | null; away_score: number | null; featured: boolean | null; settled_at: string | null; created_at: string;
  in_play?: boolean | null; live_home?: number | null; live_away?: number | null; live_note?: string | null;
  ht_home?: number | null; ht_away?: number | null;
};
export type SelectionRow = { fixture_id: string; market: string; outcome: string; odds: number; status: string };
/** Which money a bet uses: "demo" = play money (play_entries), "real" = the member's Funding wallet (ledger_entries). */
export type BetMode = "demo" | "real";
export type BetRow = {
  wallet: string | null; user_id: string; ref: string; stake: number; odds: number; potential: number; legs: number; status: string; payout: number | null; settled_at: string | null; created_at: string;
  boost_bps?: number | null; free_bet_id?: string | null; placed_by?: string | null;
};
export type LegRow = { bet_id: string; user_id: string; fixture_id: string; selection_id: string; market: string; outcome: string; label: string; odds: number; status: string; created_at: string; live?: boolean | null };
export type FreeBetRow = { user_id: string; amount: number; status: string; min_odds: number; expires_at: string; source: string; note: string | null; bet_id: string | null; granted_by: string | null; created_at: string };

/** Lets the caller attach an audit-log row to the same transaction (the web app passes auditOp). */
export type AuditFn = (action: string, target: string) => Op | null;
const noAudit: AuditFn = () => null;
const naira = (kobo: number) => `₦${(kobo / K).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

// ---------- Demo balance ----------

/** Give a member their starting demo balance, once (fixed row id). */
export async function ensurePlayGrant(userId: string): Promise<void> {
  if (await get("play_entries", `pg${userId}`)) return;
  try {
    await create("play_entries", `pg${userId}`, { user_id: userId, amount: PLAY_GRANT, kind: "grant", ref: "DEMO-START", description: "Starting demo balance", created_at: nowIso() });
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
}

export async function playBalance(userId: string): Promise<number> {
  await ensurePlayGrant(userId);
  const r = await sql<{ n: number }>(`SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("play_entries")} WHERE user_id = $1`, [userId]);
  return Number(r.rows[0]?.n ?? 0);
}

/**
 * Real Funding-wallet balance in kobo. Same rule as the rest of the app (queries/dashboard.ts fundingFrom):
 * completed entries, plus money already held for a withdrawal that is pending or processing.
 */
export async function realBalance(userId: string): Promise<number> {
  const r = await sql<{ n: number }>(
    `SELECT COALESCE(SUM(amount), 0)::bigint AS n FROM ${tableName("ledger_entries")}
     WHERE user_id = $1 AND wallet = 'funding' AND (status = 'completed' OR (amount < 0 AND status IN ('pending', 'processing')))`,
    [userId],
  );
  return Number(r.rows[0]?.n ?? 0);
}

export const betBalance = (userId: string, mode: BetMode) => (mode === "real" ? realBalance(userId) : playBalance(userId));
const modeOf = (bet: { wallet: string | null }): BetMode => (bet.wallet === "real" ? "real" : "demo");

// ---------- Placing a bet ----------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const kindOf = (bet: { free_bet_id?: string | null; boost_bps?: number | null }) => ({ free: Boolean(bet.free_bet_id), boosted: (bet.boost_bps ?? 0) > 0 });

/** Has the match kicked off? */
const started = (f: { starts_at: string }, now = Date.now()) => new Date(f.starts_at).getTime() <= now;
/** Live betting is on for this fixture and its window after kick-off hasn't run out. */
const liveNow = (f: FixtureRow, now = Date.now()) => Boolean(f.in_play) && started(f, now) && now < new Date(f.starts_at).getTime() + LIVE_WINDOW_MIN * 60_000;
/** Can a bet be taken on this fixture right now? Open, and either not started yet or being played with live betting on. */
export const takingBets = (f: FixtureRow, now = Date.now()) => f.status === "open" && (!started(f, now) || liveNow(f, now));

export type Pick = { selectionId: string; odds: number };
export type PlaceResult = { ok: true; ref: string; potential: number; boostBps: number } | { ok: false; error: string; oddsChanged?: boolean };
export type PlaceOptions = {
  /** Stake and payout limits (Admin → Settings). */
  limits?: BetLimits;
  /** Stake this free bet instead of the member's own money. */
  freeBetId?: string | null;
  /** Accumulator boost is switched on. */
  boost?: boolean;
  /** The most the house accepts to owe on one pick across all open real-money bets, in kobo. 0 = no cap. */
  liabilityCap?: number;
  /** How long a live bet waits before it is re-checked (tests pass 0). */
  inPlayDelayMs?: number;
  /**
   * An agent placing the bet for one of their customers at the counter: the stake comes out of the AGENT's balance (the customer
   * paid them cash), the bet belongs to the customer, and anything it pays goes to the customer's wallet.
   * The customer's own limits and breaks still apply. Free bets can't be used this way.
   */
  payerId?: string | null;
};

export async function placeBet(userId: string, picks: Pick[], stake: number, audit: AuditFn = noAudit, mode: BetMode = "demo", opts: PlaceOptions = {}): Promise<PlaceResult> {
  const real = mode === "real";
  const limits = opts.limits ?? DEFAULT_LIMITS;
  const freeBetId = opts.freeBetId || null;
  const payer = opts.payerId && opts.payerId !== userId ? opts.payerId : null;
  if (payer && freeBetId) return { ok: false, error: "A free bet can only be used by the customer themselves." };
  /** Whose balance the stake comes from. */
  const spender = payer ?? userId;
  if (!Array.isArray(picks) || picks.length < 1) return { ok: false, error: "Add at least one pick to your slip." };
  if (picks.length > MAX_LEGS) return { ok: false, error: `A bet can have at most ${MAX_LEGS} picks.` };
  const ids = picks.map((p) => String(p.selectionId));
  if (new Set(ids).size !== ids.length) return { ok: false, error: "The same pick is on your slip twice." };
  if (!freeBetId) {
    if (!Number.isInteger(stake) || stake < limits.minStake) return { ok: false, error: `The minimum stake is ${naira(limits.minStake)}.` };
    if (stake > limits.maxStake) return { ok: false, error: `The maximum stake is ${naira(limits.maxStake)}.` };
  }

  // A bet on a match that is being played waits a few seconds first. Everything is then checked from scratch below,
  // so if the odds moved or betting was paused in the meantime (a goal), the bet is refused.
  const early = await getMany<SelectionRow>("selections", ids);
  const earlyFixtures = await getMany<FixtureRow>("fixtures", [...early.values()].map((x) => x.fixture_id));
  if ([...earlyFixtures.values()].some((f) => started(f))) await sleep(opts.inPlayDelayMs ?? IN_PLAY_DELAY_MS);

  // Real money shares the lock withdrawals use, so a bet and a withdrawal can never spend the same balance.
  return withLock(real ? `funding:${spender}` : `play:${spender}`, async (): Promise<PlaceResult> => {
    const sels = await getMany<SelectionRow>("selections", ids);
    if (sels.size !== ids.length) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
    const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
    const now = Date.now();
    const seen = new Set<string>();
    const legs: { sel: Row<SelectionRow>; label: string; live: boolean }[] = [];
    let changed = false;
    for (const p of picks) {
      const sel = sels.get(String(p.selectionId))!;
      const f = fixtures.get(sel.fixture_id);
      if (!f) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
      const name = `${f.home} v ${f.away}`;
      if (f.status !== "open" || sel.status !== "open") return { ok: false, error: `Betting is closed for ${name}. Remove it and try again.` };
      if (!takingBets(f, now)) return { ok: false, error: `${name} has already started. Remove it and try again.` };
      if (seen.has(sel.fixture_id)) return { ok: false, error: `You can only have one pick per match (${name}).` };
      seen.add(sel.fixture_id);
      if (sel.odds !== p.odds) changed = true;
      legs.push({ sel, label: `${name}: ${pickLabel(sel.market, sel.outcome, f.home, f.away, f.sport)}`, live: started(f, now) });
    }
    if (changed) return { ok: false, oddsChanged: true, error: "The odds changed while you were choosing. Check the new odds and place the bet again." };

    const odds = legs.map((l) => l.sel.odds);
    let freeBet: Row<FreeBetRow> | null = null;
    if (freeBetId) {
      freeBet = await get<FreeBetRow>("free_bets", freeBetId);
      if (!freeBet || freeBet.user_id !== userId || freeBet.status !== "available") return { ok: false, error: "That free bet isn't available any more." };
      if (new Date(freeBet.expires_at).getTime() <= now) return { ok: false, error: "That free bet has expired." };
      if (combinedOdds(odds) < freeBet.min_odds) return { ok: false, error: `This free bet needs total odds of at least ${(freeBet.min_odds / 100).toFixed(2)}.` };
      stake = freeBet.amount;
    }
    const boost = opts.boost && !freeBet ? boostBps(odds) : 0;
    const potential = potentialFor(stake, odds, { free: Boolean(freeBet), boosted: boost > 0 });
    if (potential > limits.maxPayout) {
      return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. ${freeBet ? "Remove a pick." : "Lower your stake or remove a pick."}` };
    }
    const blocked = await rgBetBlock(userId, mode, stake, Boolean(freeBet));
    if (blocked) return { ok: false, error: blocked };
    if (!freeBet) {
      const balance = await betBalance(spender, mode);
      if (balance < stake) return { ok: false, error: real ? `Your wallet balance is ${naira(balance)}, which is less than this stake. Add funds first.` : `Your demo balance is ${naira(balance)}, which is less than this stake.` };
    }
    if (real && (opts.liabilityCap ?? 0) > 0) {
      // A soft cap: it is checked just before the bet is written, so two members betting in the same instant can pass it together.
      const owed = await liabilityBySelection(ids);
      const full = legs.find((l) => (owed.get(l.sel.$id) ?? 0) + potential > opts.liabilityCap!);
      if (full) return { ok: false, error: `We can't take any more on "${full.label}" at this stake right now. Try a smaller stake or a different pick.` };
    }

    const betId = newId();
    const ref = `BET-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const auditRow = audit(`placed bet ${ref}${payer ? ` for customer ${userId}` : ""} · ${legs.length} pick${legs.length > 1 ? "s" : ""} · ${freeBet ? "free bet" : "stake"} ${naira(stake)}${boost ? ` · boost ${boost / 100}%` : ""}${real ? "" : " (demo)"}`, ref);
    const what = (legs.length > 1 ? `Accumulator, ${legs.length} picks` : legs[0]!.label).slice(0, 280);
    await transact([
      ...(freeBet
        ? [op.update("free_bets", freeBet.$id, { status: "used", bet_id: betId })]
        : [
            real
              ? op.create("ledger_entries", newId(), {
                  user_id: spender, wallet: "funding", amount: -stake, kind: payer ? "agent_bet_stake" : "bet_stake", status: "completed", ref,
                  description: `${payer ? "Bet for a customer" : "Bet"} · ${what}`.slice(0, 290), provider: payer ? "agent" : null, created_at: at,
                })
              : op.create("play_entries", newId(), { user_id: spender, amount: -stake, kind: "stake", ref, description: what, created_at: at }),
          ]),
      ...(payer
        ? [op.create("notifications", newId(), { user_id: userId, title: "Your agent placed a bet for you", body: `Bet ${ref}: ${what}. Stake ${naira(stake)}${real ? "" : " (demo)"}. If it wins, ${naira(potential)} is paid into your wallet. See it under My Bets.`.slice(0, 990), read_at: null, created_at: at })]
        : []),
      op.create("bets", betId, {
        wallet: mode, user_id: userId, ref, stake, odds: combinedOdds(odds), potential, legs: legs.length, status: "open", payout: null, settled_at: null, created_at: at,
        boost_bps: boost || null, free_bet_id: freeBet?.$id ?? null, placed_by: payer,
      }),
      ...legs.map((l) =>
        op.create("bet_legs", newId(), {
          bet_id: betId, user_id: userId, fixture_id: l.sel.fixture_id, selection_id: l.sel.$id, market: l.sel.market, outcome: l.sel.outcome,
          label: l.label.slice(0, 250), odds: l.sel.odds, status: "open", created_at: at, live: l.live,
        }),
      ),
      ...(auditRow ? [auditRow] : []),
    ]);
    return { ok: true, ref, potential, boostBps: boost };
  });
}

/** What the house would owe on each pick if it won: the potential payout of every open real-money bet that includes it. */
async function liabilityBySelection(selectionIds: string[]): Promise<Map<string, number>> {
  if (!selectionIds.length) return new Map();
  const r = await sql<{ selection_id: string; n: number }>(
    `SELECT l.selection_id, COALESCE(SUM(b.potential), 0)::bigint AS n FROM ${tableName("bet_legs")} l JOIN ${tableName("bets")} b ON b.id = l.bet_id
     WHERE l.selection_id = ANY($1) AND l.status = 'open' AND b.status = 'open' AND b.wallet = 'real' GROUP BY l.selection_id`,
    [selectionIds],
  );
  return new Map(r.rows.map((x) => [x.selection_id, Number(x.n)]));
}

// ---------- Cash out ----------

/** Current odds for each still-open leg of these bets, or nothing for a leg whose match isn't taking bets right now. */
async function currentOdds(legs: Row<LegRow>[]): Promise<Map<string, number>> {
  const open = legs.filter((l) => l.status === "open");
  const sels = await getMany<SelectionRow>("selections", open.map((l) => l.selection_id));
  const fixtures = await getMany<FixtureRow>("fixtures", open.map((l) => l.fixture_id));
  const now = Date.now();
  const out = new Map<string, number>();
  for (const l of open) {
    const sel = sels.get(l.selection_id);
    const f = fixtures.get(l.fixture_id);
    if (sel && f && sel.status === "open" && takingBets(f, now)) out.set(l.$id, sel.odds);
  }
  return out;
}

function quote(bet: BetRow, legs: Row<LegRow>[], current: Map<string, number>, marginPct: number): number | null {
  // A free bet was never the member's money, so it can't be cashed out. The offer never exceeds what the bet could pay.
  if (bet.status !== "open" || bet.free_bet_id) return null;
  return cashOutValue(bet.stake, legs.map((l) => ({ odds: l.odds, status: l.status, current: current.get(l.$id) })), marginPct, bet.potential);
}

/** Cash-out offers for a member's open bets (bet id → kobo). Bets that can't be cashed out right now are left out. */
export async function cashOutQuotes(userId: string, marginPct: number): Promise<Record<string, number>> {
  const bets = await listAll<BetRow>("bets", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  if (!bets.length) return {};
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bets.map((b) => b.$id))]);
  const current = await currentOdds(legs);
  const out: Record<string, number> = {};
  for (const b of bets) {
    const v = quote(b, legs.filter((l) => l.bet_id === b.$id), current, marginPct);
    if (v !== null) out[b.$id] = v;
  }
  return out;
}

export type CashOutResult = { ok: true; ref: string; value: number } | { ok: false; error: string; value?: number };

/**
 * Settle an open bet early for the amount offered. `expected` is the offer the member saw: if the offer has dropped since,
 * nothing happens and the new amount comes back so they can decide again. If it went up they get the higher amount.
 */
export async function cashOut(userId: string, betId: string, expected: number, marginPct: number, audit: AuditFn = noAudit): Promise<CashOutResult> {
  return withLock(`bet:${betId}`, async (): Promise<CashOutResult> => {
    const bet = await get<BetRow>("bets", betId);
    if (!bet || bet.user_id !== userId) return { ok: false, error: "That bet wasn't found." };
    if (bet.status !== "open") return { ok: false, error: "This bet is already settled." };
    if (bet.free_bet_id) return { ok: false, error: "Bets placed with a free bet can't be cashed out." };
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", betId)]);
    const value = quote(bet, legs, await currentOdds(legs), marginPct);
    if (value === null) return { ok: false, error: "Cash out isn't available for this bet right now. It comes back when betting on its matches is open." };
    if (!Number.isInteger(expected) || value < expected) return { ok: false, value, error: `The cash-out offer changed to ${naira(value)}. Confirm again if you still want it.` };

    const at = nowIso();
    const real = modeOf(bet) === "real";
    const a = audit(`cashed out bet ${bet.ref} for ${naira(value)} (stake ${naira(bet.stake)})${real ? "" : " (demo)"}`, bet.ref);
    try {
      await transact([
        op.update("bets", betId, { status: "cashed", payout: value, settled_at: at }),
        ...legs.filter((l) => l.status === "open").map((l) => op.update("bet_legs", l.$id, { status: "cashed" })),
        // Same fixed id as a win: this bet can only ever be paid once.
        real
          ? op.create("ledger_entries", `bw${betId}`, { user_id: userId, wallet: "funding", amount: value, kind: "bet_cashout", status: "completed", ref: `${bet.ref}-C`, description: `Cash out · ${bet.ref}`, provider: null, created_at: at })
          : op.create("play_entries", `bw${betId}`, { user_id: userId, amount: value, kind: "cashout", ref: `${bet.ref}-C`, description: `Cash out · ${bet.ref}`, created_at: at }),
        op.create("notifications", newId(), { user_id: userId, title: "Bet cashed out", body: `${naira(value)}${real ? "" : " (demo)"} was added to your ${real ? "wallet" : "demo balance"} for bet ${bet.ref}.`, read_at: null, created_at: at }),
        ...(a ? [a] : []),
      ]);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This bet was settled a moment ago." };
      throw e;
    }
    return { ok: true, ref: bet.ref, value };
  });
}

// ---------- Booking codes ----------

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
export const BOOKING_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Save a set of picks under a short code anyone can load into their own slip. No money moves and no odds are locked. */
export async function createBooking(userId: string, selectionIds: string[]): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const ids = [...new Set(selectionIds.map(String))];
  if (ids.length < 1 || ids.length > MAX_LEGS || ids.length !== selectionIds.length) return { ok: false, error: `A booking code holds 1 to ${MAX_LEGS} different picks.` };
  const sels = await getMany<SelectionRow>("selections", ids);
  if (sels.size !== ids.length) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  if (new Set([...sels.values()].map((s) => s.fixture_id)).size !== ids.length) return { ok: false, error: "You can only have one pick per match." };
  if ([...sels.values()].some((s) => s.status !== "open" || !fixtures.get(s.fixture_id) || !takingBets(fixtures.get(s.fixture_id)!))) return { ok: false, error: "Betting has closed on one of your picks. Remove it and try again." };
  const today = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("bookings")} WHERE created_by = $1 AND created_at > $2`, [userId, new Date(Date.now() - 86_400_000).toISOString()]);
  if (Number(today.rows[0]?.n ?? 0) >= 50) return { ok: false, error: "You've made a lot of booking codes today. Please try again tomorrow." };
  for (let attempt = 0; ; attempt++) {
    const code = newCode();
    try {
      await create("bookings", code, { picks: JSON.stringify(ids), created_by: userId, uses: 0, created_at: nowIso() });
      return { ok: true, code };
    } catch (e) {
      if (!isConflict(e) || attempt > 4) throw e;
    }
  }
}

/** The picks behind a booking code that can still be bet on: fixture id → "market:outcome". `dropped` = picks that have closed. */
export async function loadBooking(code: string): Promise<{ picks: Record<string, string>; dropped: number } | null> {
  const c = code.trim().toUpperCase();
  if (!BOOKING_RE.test(c)) return null;
  const row = await get<{ picks: string }>("bookings", c);
  if (!row) return null;
  let ids: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.picks);
    if (Array.isArray(parsed)) ids = parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_LEGS);
  } catch {
    return null;
  }
  const sels = await getMany<SelectionRow>("selections", ids);
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  const picks: Record<string, string> = {};
  for (const id of ids) {
    const s = sels.get(id);
    const f = s ? fixtures.get(s.fixture_id) : undefined;
    if (s && f && s.status === "open" && takingBets(f)) picks[s.fixture_id] = `${s.market}:${s.outcome}`;
  }
  sql(`UPDATE ${tableName("bookings")} SET uses = COALESCE(uses, 0) + 1 WHERE id = $1`, [c]).catch(() => {});
  return { picks, dropped: ids.length - Object.keys(picks).length };
}

// ---------- Fixtures (admin) ----------

export type NewFixture = {
  sport: string; league: string; home: string; away: string; startsAt: string; odds: Record<string, number>; createdBy?: string | null;
  /** Set when the data feed imported it ("apif:<provider id>"). Unique, so a fixture can't be imported twice. */
  extId?: string | null;
};

/** Create a fixture and its prices. `odds` keys are "market:outcome" (e.g. "1x2:home", "ou25:over"); see checkPrices for the rules. */
export async function createFixture(f: NewFixture, audit: AuditFn = noAudit): Promise<string> {
  const checked = checkPrices(f.sport, f.odds);
  if ("error" in checked) throw new Error(checked.error);
  const main = mainMarket(f.sport);
  if (!Object.keys(checked.prices).some((k) => k.startsWith(`${main}:`))) throw new Error(`A ${f.sport} fixture needs ${main === "1x2" ? "match result" : "winner"} odds.`);
  const id = newId();
  const ops: Op[] = [
    op.create("fixtures", id, {
      sport: f.sport, league: f.league, home: f.home, away: f.away, starts_at: f.startsAt, status: "open", home_score: null, away_score: null,
      featured: false, created_by: f.createdBy ?? null, settled_at: null, created_at: nowIso(), in_play: false, ext_id: f.extId ?? null, odds_at: f.extId ? nowIso() : null,
    }),
  ];
  for (const [k, odds] of Object.entries(checked.prices)) {
    const [market, outcome] = k.split(":") as [string, string];
    ops.push(op.create("selections", selectionId(id, market, outcome), { fixture_id: id, market, outcome, odds, status: "open" }));
  }
  const a = audit(`created fixture ${f.home} v ${f.away} (${f.league})`, id);
  if (a) ops.push(a);
  await transact(ops);
  return id;
}

export type AdminResult = { ok: true; message: string } | { ok: false; error: string };

/**
 * Change prices on a fixture that is still taking bets, and add any new markets in `odds` (each must be complete).
 * Bets already placed keep the odds they were placed at.
 */
export async function updateOdds(fixtureId: string, odds: Record<string, number>, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is finished, so its odds can't change." };
    const current = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
    const have = new Set(current.map((s) => `${s.market}:${s.outcome}`));
    const added = Object.fromEntries(Object.entries(odds).filter(([k]) => !have.has(k)));
    const checked = checkPrices(f.sport, added);
    if ("error" in checked) return { ok: false, error: checked.error };
    const ops: Op[] = [];
    const notes: string[] = [];
    for (const s of current) {
      const next = odds[`${s.market}:${s.outcome}`];
      if (next && next !== s.odds) {
        ops.push(op.update("selections", s.$id, { odds: next }));
        notes.push(`${s.market} ${s.outcome} ${(s.odds / 100).toFixed(2)} → ${(next / 100).toFixed(2)}`);
      }
    }
    for (const [k, v] of Object.entries(checked.prices)) {
      const [market, outcome] = k.split(":") as [string, string];
      ops.push(op.create("selections", selectionId(fixtureId, market, outcome), { fixture_id: fixtureId, market, outcome, odds: v, status: "open" }));
      notes.push(`added ${market} ${outcome} ${(v / 100).toFixed(2)}`);
    }
    if (ops.length === 0) return { ok: true, message: "Nothing changed." };
    const a = audit(`changed odds on ${f.home} v ${f.away}: ${notes.join("; ")}`.slice(0, 900), fixtureId);
    if (a) ops.push(a);
    await transact(ops);
    return { ok: true, message: "Odds updated. Bets already placed keep their old odds." };
  });
}

/** Stop or resume taking bets on a fixture. */
export async function setBetting(fixtureId: string, open: boolean, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is already finished." };
    if (open && started(f) && !liveNow(f)) return { ok: false, error: f.in_play ? "Live betting on this match has run past its time limit. Enter the result instead." : "This match has kicked off. Turn on live betting first if you want to take bets during the match." };
    const a = audit(`${open ? "reopened" : "closed"} betting on ${f.home} v ${f.away}`, fixtureId);
    await transact([op.update("fixtures", fixtureId, { status: open ? "open" : "closed" }), ...(a ? [a] : [])]);
    return { ok: true, message: open ? "Betting is open again." : "Betting is closed." };
  });
}

// ---------- Live (in-play) betting ----------

/**
 * Switch live betting on or off for a fixture. On: bets are still taken after kick-off, until an admin stops them, the result
 * is entered, or the time limit after kick-off passes. Only switch it on for a match somebody is actually watching.
 */
export async function setInPlay(fixtureId: string, on: boolean, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is already finished." };
    if (Boolean(f.in_play) === on) return { ok: true, message: on ? "Live betting is already on." : "Live betting is already off." };
    const a = audit(`turned live betting ${on ? "ON" : "off"} for ${f.home} v ${f.away}`, fixtureId);
    // Switching it off after kick-off also stops betting, so the fixture doesn't look open when it isn't.
    const patch: Record<string, unknown> = { in_play: on };
    if (!on && started(f)) patch.status = "closed";
    await transact([op.update("fixtures", fixtureId, patch), ...(a ? [a] : [])]);
    return { ok: true, message: on ? `Live betting is on. Bets are taken during the match for up to ${LIVE_WINDOW_MIN} minutes after kick-off, with a short delay on each bet.` : "Live betting is off." };
  });
}

/**
 * Record the score during a live match. Betting on the fixture is paused at the same moment, because the old odds are now
 * wrong: update the odds, then resume betting. This is NOT the final result and pays nothing.
 */
export async function setLiveScore(fixtureId: string, home: number, away: number, note: string, audit: AuditFn = noAudit): Promise<AdminResult> {
  if (!Number.isInteger(home) || !Number.isInteger(away) || home < 0 || away < 0 || home > 999 || away > 999) return { ok: false, error: "Enter the score as two whole numbers." };
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "open" && f.status !== "closed") return { ok: false, error: "This fixture is already finished." };
    if (!started(f)) return { ok: false, error: "This match hasn't kicked off yet." };
    const changed = (f.live_home ?? 0) !== home || (f.live_away ?? 0) !== away;
    const a = audit(`live score ${f.home} ${home}–${away} ${f.away}${note ? ` (${note})` : ""}${changed ? " · betting paused" : ""}`, fixtureId);
    await transact([op.update("fixtures", fixtureId, { live_home: home, live_away: away, live_note: note.slice(0, 40) || null, ...(changed ? { status: "closed" } : {}) }), ...(a ? [a] : [])]);
    return { ok: true, message: changed ? "Score saved and betting paused. Update the odds, then press Resume betting." : "Saved." };
  });
}

// ---------- Settlement ----------

/** Decide one leg, and finish its bet if that leg decides it. Locked per bet so two fixtures settling at once can't trip over an accumulator. */
async function settleLeg(leg: Row<LegRow>, result: LegResult): Promise<"paid" | "lost" | "refunded" | "waiting"> {
  return withLock(`bet:${leg.bet_id}`, async () => {
    const bet = await get<BetRow>("bets", leg.bet_id);
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", leg.bet_id)]);
    const mine = legs.find((l) => l.$id === leg.$id);
    if (!bet || !mine) return "waiting";
    const ops: Op[] = [];
    if (mine.status === "open") ops.push(op.update("bet_legs", mine.$id, { status: result }));
    const after = legs.map((l) => ({ odds: l.odds, status: l.$id === mine.$id && mine.status === "open" ? result : l.status }));
    const outcome = bet.status === "open" ? betOutcome(bet.stake, after, kindOf(bet), bet.potential) : null;
    let state: "paid" | "lost" | "refunded" | "waiting" = "waiting";
    if (outcome) {
      const at = nowIso();
      ops.push(op.update("bets", leg.bet_id, { status: outcome.status, payout: outcome.payout, settled_at: at }));
      const real = modeOf(bet) === "real";
      if (outcome.payout > 0) {
        // Fixed id: this bet can only ever be paid once. It is paid into the same kind of money it was staked from.
        const description = outcome.status === "void" ? `Stake returned · ${bet.ref}` : bet.free_bet_id ? `Free bet winnings · ${bet.ref}` : `Winnings · ${bet.ref}`;
        ops.push(
          real
            ? op.create("ledger_entries", `bw${leg.bet_id}`, {
                user_id: bet.user_id, wallet: "funding", amount: outcome.payout, kind: outcome.status === "void" ? "bet_refund" : "bet_win", status: "completed",
                ref: `${bet.ref}-W`, description, provider: null, created_at: at,
              })
            : op.create("play_entries", `bw${leg.bet_id}`, { user_id: bet.user_id, amount: outcome.payout, kind: outcome.status === "void" ? "refund" : "win", ref: `${bet.ref}-W`, description, created_at: at }),
        );
      }
      // A cancelled bet placed with a free bet gives the free bet back (with at least 3 more days to use it).
      const freeBack = outcome.status === "void" && bet.free_bet_id ? await get<FreeBetRow>("free_bets", bet.free_bet_id) : null;
      if (freeBack && freeBack.status === "used") {
        const min = new Date(Date.now() + 3 * 86_400_000).toISOString();
        ops.push(op.update("free_bets", freeBack.$id, { status: "available", bet_id: null, expires_at: freeBack.expires_at > min ? freeBack.expires_at : min }));
      }
      ops.push(op.create("notifications", newId(), {
        user_id: bet.user_id,
        title: outcome.status === "won" ? "Your bet won" : outcome.status === "void" ? (bet.free_bet_id ? "Bet cancelled, free bet returned" : "Bet cancelled, stake returned") : "Your bet lost",
        body:
          outcome.status === "lost" ? `Bet ${bet.ref} did not win.`
          : outcome.status === "void" && bet.free_bet_id ? `Bet ${bet.ref} was cancelled. Your free bet is available again.`
          : real ? `${naira(outcome.payout)} was added to your wallet for bet ${bet.ref}.` : `${naira(outcome.payout)} (demo) was added to your demo balance for bet ${bet.ref}.`,
        read_at: null, created_at: at,
      }));
      state = outcome.status === "won" ? "paid" : outcome.status === "void" ? "refunded" : "lost";
    }
    if (ops.length === 0) return "waiting";
    try {
      await transact(ops);
    } catch (e) {
      // The fixed payout id already exists: this bet was settled by an earlier run. Nothing more to do.
      if (isConflict(e)) return "waiting";
      throw e;
    }
    return state;
  });
}

async function sweepLegs(fixtureId: string, decide: (leg: Row<LegRow>) => LegResult) {
  const open = await listAll<LegRow>("bet_legs", [Q.equal("fixture_id", fixtureId), Q.equal("status", "open")]);
  const tally = { legs: open.length, paid: 0, lost: 0, refunded: 0 };
  for (const leg of open) {
    const r = await settleLeg(leg, decide(leg));
    if (r !== "waiting") tally[r]++;
  }
  return tally;
}

const scoreOk = (n: number) => Number.isInteger(n) && n >= 0 && n <= 999;

/**
 * Enter the final score (and the half-time score when the fixture has first-half markets) and pay out. Safe to run again with
 * the same score (it only finishes whatever is still open), so a crash halfway through loses nothing. A different score on an
 * already-settled fixture is refused.
 */
export async function settleFixture(fixtureId: string, home: number, away: number, audit: AuditFn = noAudit, ht: HalfTime = null): Promise<AdminResult> {
  if (!scoreOk(home) || !scoreOk(away)) return { ok: false, error: "Enter the final score as two whole numbers." };
  if (ht && (!scoreOk(ht.home) || !scoreOk(ht.away) || ht.home > home || ht.away > away)) return { ok: false, error: "The half-time score can't be higher than the final score." };
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status === "void") return { ok: false, error: "This fixture was cancelled and its stakes were returned." };
    if (new Date(f.starts_at).getTime() > Date.now()) return { ok: false, error: "This match hasn't kicked off yet, so it can't have a result." };
    let half = ht;
    if (f.status === "settled") {
      if (f.home_score !== home || f.away_score !== away) return { ok: false, error: `This fixture was already settled at ${f.home_score}–${f.away_score} and bets were paid on that score.` };
      half = f.ht_home != null && f.ht_away != null ? { home: f.ht_home, away: f.ht_away } : null;
    } else {
      const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
      if (!half && sels.some((s) => parseMarket(s.market)?.family === "ht1x2")) return { ok: false, error: "This match has first-half bets, so enter the half-time score too." };
      const a = audit(`settled ${f.home} v ${f.away} at ${home}–${away}${half ? ` (half time ${half.home}–${half.away})` : ""}`, fixtureId);
      await transact([
        op.update("fixtures", fixtureId, { status: "settled", home_score: home, away_score: away, ht_home: half?.home ?? null, ht_away: half?.away ?? null, settled_at: nowIso() }),
        ...sels.map((s) => op.update("selections", s.$id, { status: resolveOutcome(s.market, s.outcome, home, away, half) })),
        ...(a ? [a] : []),
      ]);
    }
    const t = await sweepLegs(fixtureId, (leg) => resolveOutcome(leg.market, leg.outcome, home, away, half));
    return { ok: true, message: `Settled at ${home}–${away}. ${t.legs} pick${t.legs === 1 ? "" : "s"} decided: ${t.paid} bet${t.paid === 1 ? "" : "s"} paid, ${t.lost} lost, ${t.refunded} refunded.` };
  });
}

/** Cancel a fixture (postponed, abandoned). Its picks become void: singles are refunded, accumulators carry on without it. */
export async function voidFixture(fixtureId: string, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status === "settled") return { ok: false, error: "This fixture was already settled and paid." };
    if (f.status !== "void") {
      const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
      const a = audit(`cancelled fixture ${f.home} v ${f.away} (stakes returned)`, fixtureId);
      await transact([op.update("fixtures", fixtureId, { status: "void", settled_at: nowIso() }), ...sels.map((s) => op.update("selections", s.$id, { status: "void" })), ...(a ? [a] : [])]);
    }
    const t = await sweepLegs(fixtureId, () => "void");
    return { ok: true, message: `Cancelled. ${t.legs} pick${t.legs === 1 ? "" : "s"} made void, ${t.refunded} bet${t.refunded === 1 ? "" : "s"} refunded.` };
  });
}

/** Finish a settlement or cancellation that stopped halfway (for example the server restarted). Pays nothing twice. */
export async function finishSettlement(fixtureId: string): Promise<AdminResult> {
  const f = await get<FixtureRow>("fixtures", fixtureId);
  if (!f) return { ok: false, error: "That fixture no longer exists." };
  if (f.status === "void") return voidFixture(fixtureId);
  if (f.status === "settled" && f.home_score !== null && f.away_score !== null) {
    return settleFixture(fixtureId, f.home_score, f.away_score, noAudit, f.ht_home != null && f.ht_away != null ? { home: f.ht_home, away: f.ht_away } : null);
  }
  return { ok: false, error: "This fixture hasn't been settled yet." };
}

/** Demo fixtures (made-up teams in "Demo …" leagues) still open. They must be cancelled before real money is switched on. */
export async function openDemoFixtures(): Promise<Row<FixtureRow>[]> {
  const rows = await listAll<FixtureRow>("fixtures", [Q.equal("status", ["open", "closed"])]);
  return rows.filter((f) => f.league.startsWith("Demo "));
}

/** What the house would owe if every open real-money bet won. Shown to admins. */
export async function realExposure(): Promise<{ bets: number; staked: number; potential: number }> {
  const r = await sql<{ bets: number; staked: number; potential: number }>(
    `SELECT COUNT(*)::bigint AS bets, COALESCE(SUM(stake), 0)::bigint AS staked, COALESCE(SUM(potential), 0)::bigint AS potential FROM ${tableName("bets")} WHERE status = 'open' AND wallet = 'real'`,
  );
  const x = r.rows[0];
  return { bets: Number(x?.bets ?? 0), staked: Number(x?.staked ?? 0), potential: Number(x?.potential ?? 0) };
}

// ---------- Reads ----------

export type FixtureView = {
  id: string; sport: string; league: string; home: string; away: string; startsAt: string; status: string; homeScore: number | null; awayScore: number | null;
  /** Live betting is switched on for this fixture. */
  inPlay: boolean;
  /** The match has kicked off. */
  live: boolean;
  liveHome: number | null; liveAway: number | null; liveNote: string | null;
  prices: Record<string, { id: string; odds: number; status: string }>;
};

async function withPrices(rows: Row<FixtureRow>[]): Promise<FixtureView[]> {
  const sels = rows.length ? await listAll<SelectionRow>("selections", [Q.equal("fixture_id", rows.map((r) => r.$id))]) : [];
  const now = Date.now();
  return rows.map((f) => ({
    id: f.$id, sport: f.sport, league: f.league, home: f.home, away: f.away, startsAt: f.starts_at, status: f.status, homeScore: f.home_score, awayScore: f.away_score,
    inPlay: Boolean(f.in_play), live: started(f, now), liveHome: f.live_home ?? null, liveAway: f.live_away ?? null, liveNote: f.live_note ?? null,
    prices: Object.fromEntries(sels.filter((s) => s.fixture_id === f.$id).map((s) => [`${s.market}:${s.outcome}`, { id: s.$id, odds: s.odds, status: s.status }])),
  }));
}

/** Fixtures members can bet on right now: open, and either not started or live. Live matches first, then soonest first. */
export async function listOpenFixtures(): Promise<FixtureView[]> {
  const since = new Date(Date.now() - LIVE_WINDOW_MIN * 60_000).toISOString();
  const { rows } = await list<FixtureRow>("fixtures", [Q.equal("status", "open"), Q.gt("starts_at", since), Q.asc("starts_at"), Q.limit(150)]);
  const now = Date.now();
  const views = await withPrices(rows.filter((f) => takingBets(f, now)));
  return [...views.filter((v) => v.live), ...views.filter((v) => !v.live)].slice(0, 100);
}

export async function listFixturesAdmin(): Promise<(FixtureView & { openLegs: number; started: boolean; liveOpen: boolean })[]> {
  const { rows } = await list<FixtureRow>("fixtures", [Q.desc("starts_at"), Q.limit(200)]);
  const views = await withPrices(rows);
  if (!views.length) return [];
  const r = await sql<{ fixture_id: string; n: number }>(
    `SELECT fixture_id, COUNT(*)::bigint AS n FROM ${tableName("bet_legs")} WHERE status = 'open' AND fixture_id = ANY($1) GROUP BY fixture_id`,
    [views.map((v) => v.id)],
  );
  const open = new Map(r.rows.map((x) => [x.fixture_id, Number(x.n)]));
  const now = Date.now();
  const byId = new Map(rows.map((f) => [f.$id, f]));
  return views.map((v) => ({ ...v, openLegs: open.get(v.id) ?? 0, started: v.live, liveOpen: liveNow(byId.get(v.id)!, now) }));
}

export type BetView = {
  mode: BetMode; id: string; ref: string; stake: number; odds: number; potential: number; status: string; payout: number | null; createdAt: string;
  boostBps: number; freeBet: boolean;
  legs: { label: string; odds: number; status: string; selectionId: string; live: boolean }[];
};

export async function listBets(userId: string, limit = 50): Promise<BetView[]> {
  const { rows } = await list<BetRow>("bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]);
  const legs = rows.length ? await listAll<LegRow>("bet_legs", [Q.equal("bet_id", rows.map((b) => b.$id)), Q.asc("created_at")]) : [];
  return rows.map((b) => ({
    mode: modeOf(b), id: b.$id, ref: b.ref, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
    boostBps: b.boost_bps ?? 0, freeBet: Boolean(b.free_bet_id),
    legs: legs.filter((l) => l.bet_id === b.$id).map((l) => ({ label: l.label, odds: l.odds, status: l.status, selectionId: l.selection_id, live: Boolean(l.live) })),
  }));
}

// ---------- Risk ----------

export type Exposure = {
  fixtureId: string; name: string; league: string; startsAt: string; status: string; live: boolean;
  bets: number; staked: number;
  /** Per pick: how many open bets include it, and the most they could pay if it wins (accumulators counted in full). */
  picks: { label: string; bets: number; singles: number; potential: number }[];
  /** The largest amount owed on any one pick of this fixture. */
  worst: number;
};

/** Open bets by fixture and pick, for the kind of money asked for. Biggest worst-case first. */
export async function exposureByFixture(mode: BetMode): Promise<Exposure[]> {
  const r = await sql<{ fixture_id: string; market: string; outcome: string; bets: number; staked: number; singles: number; potential: number }>(
    `SELECT l.fixture_id, l.market, l.outcome, COUNT(*)::bigint AS bets, COALESCE(SUM(b.stake), 0)::bigint AS staked,
            COALESCE(SUM(CASE WHEN b.legs = 1 THEN b.potential ELSE 0 END), 0)::bigint AS singles, COALESCE(SUM(b.potential), 0)::bigint AS potential
     FROM ${tableName("bet_legs")} l JOIN ${tableName("bets")} b ON b.id = l.bet_id
     WHERE l.status = 'open' AND b.status = 'open' AND COALESCE(b.wallet, 'demo') = $1 GROUP BY l.fixture_id, l.market, l.outcome`,
    [mode],
  );
  const fixtures = await getMany<FixtureRow>("fixtures", r.rows.map((x) => x.fixture_id));
  const out = new Map<string, Exposure>();
  for (const x of r.rows) {
    const f = fixtures.get(x.fixture_id);
    if (!f) continue;
    const e = out.get(x.fixture_id) ?? { fixtureId: x.fixture_id, name: `${f.home} v ${f.away}`, league: f.league, startsAt: f.starts_at, status: f.status, live: started(f), bets: 0, staked: 0, picks: [], worst: 0 };
    e.bets += Number(x.bets);
    e.staked += Number(x.staked);
    e.picks.push({ label: pickLabel(x.market, x.outcome, f.home, f.away, f.sport), bets: Number(x.bets), singles: Number(x.singles), potential: Number(x.potential) });
    e.worst = Math.max(e.worst, Number(x.potential));
    out.set(x.fixture_id, e);
  }
  return [...out.values()].map((e) => ({ ...e, picks: e.picks.sort((a, b) => b.potential - a.potential) })).sort((a, b) => b.worst - a.worst);
}

/** The largest open bets, for the kind of money asked for. */
export async function biggestOpenBets(mode: BetMode, limit = 10): Promise<{ id: string; ref: string; userId: string; stake: number; potential: number; legs: number; createdAt: string }[]> {
  const r = await sql<{ id: string; ref: string; user_id: string; stake: number; potential: number; legs: number; created_at: string }>(
    `SELECT id, ref, user_id, stake, potential, legs, created_at FROM ${tableName("bets")} WHERE status = 'open' AND COALESCE(wallet, 'demo') = $1 ORDER BY potential DESC LIMIT ${Math.max(1, Math.min(50, limit))}`,
    [mode],
  );
  return r.rows.map((b) => ({ id: b.id, ref: b.ref, userId: b.user_id, stake: Number(b.stake), potential: Number(b.potential), legs: Number(b.legs), createdAt: b.created_at }));
}

// ---------- Leaderboard ----------

export type Leader = { userId: string; bets: number; wins: number; profit: number; best: number };

/** Members ranked by what they won, net of stakes, on bets settled in the last `days` days. Only members in profit are listed. */
export async function leaderboard(mode: BetMode, days = 7, limit = 20): Promise<Leader[]> {
  const r = await sql<{ user_id: string; bets: number; wins: number; profit: number; best: number }>(
    `SELECT user_id, COUNT(*)::bigint AS bets, COUNT(*) FILTER (WHERE status = 'won')::bigint AS wins,
            (COALESCE(SUM(COALESCE(payout, 0)), 0) - COALESCE(SUM(CASE WHEN free_bet_id IS NULL THEN stake ELSE 0 END), 0))::bigint AS profit,
            COALESCE(MAX(COALESCE(payout, 0)), 0)::bigint AS best
     FROM ${tableName("bets")} WHERE status IN ('won', 'lost', 'cashed') AND settled_at > $1 AND COALESCE(wallet, 'demo') = $2
     GROUP BY user_id
     HAVING (COALESCE(SUM(COALESCE(payout, 0)), 0) - COALESCE(SUM(CASE WHEN free_bet_id IS NULL THEN stake ELSE 0 END), 0)) > 0
     ORDER BY profit DESC LIMIT ${Math.max(1, Math.min(100, limit))}`,
    [new Date(Date.now() - days * 86_400_000).toISOString(), mode],
  );
  return r.rows.map((x) => ({ userId: x.user_id, bets: Number(x.bets), wins: Number(x.wins), profit: Number(x.profit), best: Number(x.best) }));
}
