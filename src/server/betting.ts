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
import { create, forget, get, getMany, isConflict, list, listAll, newId, nowIso, op, Q, tableName, transact, ttl, update, withLock, type Op, type Row } from "./appwrite.ts";
import { sql } from "./sql.ts";
import {
  betOutcome, boostBps, boostTopOf, insuranceFee, cashOutValue, FLEX_RULES, SYSTEM_MAX_LEGS, SYSTEM_MIN_LEGS, systemLines, checkPrices, combinedOdds, DEFAULT_LIMITS, IN_PLAY_DELAY_MS, K, LIVE_WINDOW_MIN, mainMarket, MAX_LEGS, parseMarket, pickLabel, PLAY_GRANT, potentialFor,
  insuredAmount, isEventMarket, isPlayerMarket, outcomesOf, resolveOutcome, selectionId, HALF_FAMILIES, type BetLimits, type Family, type HalfTime, type Insurance, type LegResult,
} from "../lib/betting.ts";
import { builderPrice, deriveFootballPrices, HALF_MARKETS } from "../lib/builder.ts";
import { rgBetBlock } from "./rg.ts";
import { freeBetOps } from "./promos.ts";
import { notifyFavourites } from "./favourites.ts";

export type FixtureRow = {
  sport: string; league: string; home: string; away: string; starts_at: string; status: string;
  home_score: number | null; away_score: number | null; featured: boolean | null; settled_at: string | null; created_at: string;
  in_play?: boolean | null; live_home?: number | null; live_away?: number | null; live_note?: string | null;
  ht_home?: number | null; ht_away?: number | null; ext_id?: string | null;
  stream_url?: string | null;
};
export type SelectionRow = { fixture_id: string; market: string; outcome: string; odds: number; status: string };
/** Which money a bet uses: "demo" = play money (play_entries), "real" = the member's Funding wallet (ledger_entries). */
export type BetMode = "demo" | "real";
export type BetRow = {
  wallet: string | null; user_id: string; ref: string; stake: number; odds: number; potential: number; legs: number; status: string; payout: number | null; settled_at: string | null; created_at: string;
  boost_bps?: number | null; free_bet_id?: string | null; placed_by?: string | null;
  insured?: number | null; part_bps?: number | null; cashed_part?: number | null; auto_cashout?: number | null;
  /** Bet Builder price (x100) when the picks are from one match and priced together. */
  builder_odds?: number | null;
  /** An agent's cash ticket was paid out in cash at this time. */
  cash_paid_at?: string | null;
  cut?: number | null; system_k?: number | null; special_id?: string | null;
  group_id?: string | null; insure_fee?: number | null; copied_from?: string | null; copy_bps?: number | null;
  promo_id?: string | null; promo_bps?: number | null;
};
/** Share of a bet still running after partial cash-outs, in basis points. */
const partOf = (bet: { part_bps?: number | null }) => bet.part_bps ?? 10_000;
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
const kindOf = (bet: Pick2<BetRow, "free_bet_id" | "boost_bps" | "builder_odds" | "cut" | "system_k">, legOdds: number[] = []) => ({
  free: Boolean(bet.free_bet_id), boosted: (bet.boost_bps ?? 0) > 0, builderOdds: bet.builder_odds ?? null,
  boostTop: (bet.boost_bps ?? 0) > 0 ? boostTopOf(bet.boost_bps!, legOdds) : undefined, cut: bet.cut ?? null, system: bet.system_k ?? null,
});
type Pick2<T, K extends keyof T> = { [P in K]?: T[P] };
/** Bets paid by their own rules (Flexi Cut, system, boosted combo, Bet Builder): no cash-out, editing or insurance. */
const special = (b: Pick2<BetRow, "cut" | "system_k" | "builder_odds" | "group_id">) => Boolean(b.cut || b.system_k || b.builder_odds || b.group_id);

/** Has the match kicked off? */
const started = (f: { starts_at: string }, now = Date.now()) => new Date(f.starts_at).getTime() <= now;
/** Live betting is on for this fixture and its window after kick-off hasn't run out. */
const liveNow = (f: FixtureRow, now = Date.now()) => Boolean(f.in_play) && started(f, now) && now < new Date(f.starts_at).getTime() + LIVE_WINDOW_MIN * 60_000;
/** Can a bet be taken on this fixture right now? Open, and either not started yet or being played with live betting on. */
/** Made-up practice fixtures from the demo days ("Demo …" leagues). The site runs on real money, so they never take bets. */
export const isDemoFixture = (f: { league: string }) => f.league.startsWith("Demo ");
export const takingBets = (f: FixtureRow, now = Date.now()) => f.status === "open" && !isDemoFixture(f) && (!started(f, now) || liveNow(f, now));

export type Pick = { selectionId: string; odds: number };
export type PlaceResult = { ok: true; ref: string; potential: number; boostBps: number; insured: number } | { ok: false; error: string; oddsChanged?: boolean };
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
  /** Acca insurance rules (Admin → Settings). Free bets and agents' counter bets are never insured. */
  insurance?: Insurance | null;
  /**
   * Edit Bet: this new bet replaces one of the member's own open bets, in the same transaction. The old stake is returned and
   * counts towards the balance check. Only before any of the old bet's matches has started.
   */
  replaceBetId?: string | null;
  /**
   * Bet Builder: every pick is from the same football match (before kick-off) and the bet is priced as one, from a model fitted
   * to that match (lib/builder.ts). `odds` is the price the member saw; if it moved, the bet is refused like any odds change.
   */
  builder?: { odds: number } | null;
  /** The top boost % of the accumulator boost table (Admin → Settings). */
  boostTop?: number;
  /** Flexi Cut: the bet still wins with up to this many losing picks (1–3). */
  cut?: number | null;
  /** System bet: every combination of this many picks is a line; the stake is split evenly between the lines. */
  system?: number | null;
  /** A boosted combo from the admin (tips row): the slip must be exactly its picks, at its boosted price, up to its stake limit. */
  boosted?: { tipId: string; odds: number } | null;
  /**
   * Group ticket: the pool was already taken from the members' wallets (group_stake rows) and is placed under the organiser
   * (userId). No stake is taken here; winnings are split between the members by their share when the bet settles.
   */
  group?: { id: string } | null;
  /** The member buys insurance (fee on top of the stake): stake back in cash if exactly one pick loses. */
  buyInsurance?: boolean;
  /** Copied from a public tipster's booking code: the tipster earns `bps` of the profit if it wins. */
  copied?: { from: string; bps: number } | null;
  /** League specials running now (Admin → Promotions): a bet with every pick in the league earns `bps` extra of its profit if it wins. */
  specials?: { id: string; league: string; bps: number }[];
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
  if ([...earlyFixtures.values()].some((f) => started(f))) await sleep(opts.inPlayDelayMs ?? limits.liveDelayMs ?? IN_PLAY_DELAY_MS);

  // Real money shares the lock withdrawals use, so a bet and a withdrawal can never spend the same balance.
  return withLock(real ? `funding:${spender}` : `play:${spender}`, async (): Promise<PlaceResult> => {
    const sels = await getMany<SelectionRow>("selections", ids);
    if (sels.size !== ids.length) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
    const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
    // Player picks are labelled with the player's name.
    const playerIds = [...sels.values()].filter((s) => isPlayerMarket(s.market)).map((s) => s.outcome);
    if (playerIds.length) await (await import("./playerstats.ts")).loadPlayerNames(playerIds);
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
      if (seen.has(sel.fixture_id) && !opts.builder) return { ok: false, error: `You can only have one pick per match (${name}).` };
      seen.add(sel.fixture_id);
      if (sel.odds !== p.odds) changed = true;
      legs.push({ sel, label: `${name}: ${pickLabel(sel.market, sel.outcome, f.home, f.away, f.sport)}`, live: started(f, now) });
    }
    if (changed) return { ok: false, oddsChanged: true, error: "The odds changed while you were choosing. Check the new odds and place the bet again." };
    // Live bets have their own (lower) maximum stake: live scores reach the site a little after TV.
    if (legs.some((l) => l.live) && limits.liveMaxStake && !freeBetId && stake > limits.liveMaxStake)
      return { ok: false, error: `The maximum stake on a match that has started is ${naira(limits.liveMaxStake)}.` };

    let builderOdds: number | null = null;
    if (opts.builder) {
      if (seen.size !== 1) return { ok: false, error: "A Bet Builder takes picks from one match only." };
      const f = fixtures.get([...seen][0]!)!;
      if (f.sport !== "Football") return { ok: false, error: "Bet Builder is for football matches." };
      if (started(f, now)) return { ok: false, error: "Bet Builder closes at kick-off." };
      if (opts.freeBetId) return { ok: false, error: "Free bets can't be used on a Bet Builder." };
      const all = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", f.$id), Q.equal("status", "open")]);
      const ev = legs.some((l) => isEventMarket(l.sel.market)) ? await (await import("./playerstats.ts")).eventModel(f.$id) : null;
      const priced = builderPrice(Object.fromEntries(all.map((x) => [`${x.market}:${x.outcome}`, x.odds])), legs.map((l) => ({ market: l.sel.market, outcome: l.sel.outcome, odds: l.sel.odds })), ev);
      if ("error" in priced) return { ok: false, error: priced.error };
      if (priced.odds !== opts.builder.odds) return { ok: false, oddsChanged: true, error: "The Bet Builder price changed. Check the new price and place the bet again." };
      builderOdds = priced.odds;
    }

    // Flexi Cut, system bets and boosted combos are plain pre-match bets with the member's own money.
    const cut = opts.cut ? Math.floor(Number(opts.cut)) : 0;
    const sysK = opts.system ? Math.floor(Number(opts.system)) : 0;
    let specialId: string | null = null;
    if (opts.group && (freeBetId || payer || opts.replaceBetId || opts.builder || cut || sysK || opts.boosted || opts.buyInsurance)) return { ok: false, error: "A group ticket is a plain single or accumulator." };
    if ((cut || sysK || opts.boosted) && (freeBetId || payer || opts.replaceBetId || opts.builder || (cut && sysK))) return { ok: false, error: "That kind of bet can't be combined with a free bet, an agent's counter, Bet Builder or editing." };
    if (cut) {
      const rule = FLEX_RULES.find((r) => r.cut === cut);
      if (!rule) return { ok: false, error: "Flexi Cut can be 1, 2 or 3 picks." };
      if (legs.length < rule.minLegs) return { ok: false, error: `Flexi Cut ${cut} needs at least ${rule.minLegs} picks.` };
    }
    if (sysK) {
      if (legs.length < SYSTEM_MIN_LEGS || legs.length > SYSTEM_MAX_LEGS) return { ok: false, error: `A system bet takes ${SYSTEM_MIN_LEGS} to ${SYSTEM_MAX_LEGS} picks.` };
      if (sysK < 2 || sysK >= legs.length) return { ok: false, error: `Choose combinations of 2 to ${legs.length - 1} picks.` };
      const lines = systemLines(legs.length, sysK);
      if (stake < lines * 10 * K) return { ok: false, error: `This system has ${lines} lines, so the stake must be at least ${naira(lines * 10 * K)} (₦10 a line).` };
    }
    if (opts.boosted) {
      const tip = await get<{ code: string; active: boolean | null; boost_odds: number | null; max_stake: number | null; title: string }>("tips", opts.boosted.tipId);
      if (!tip || !tip.active || !tip.boost_odds) return { ok: false, error: "That boosted combo isn't available any more." };
      if (tip.boost_odds !== opts.boosted.odds) return { ok: false, oddsChanged: true, error: "The boosted price changed. Check it and place the bet again." };
      const booking = await get<{ picks: string }>("bookings", tip.code);
      const want = new Set<string>(booking ? (JSON.parse(booking.picks) as string[]) : []);
      if (want.size !== ids.length || ids.some((id) => !want.has(id))) return { ok: false, error: "A boosted combo is placed exactly as offered. Refresh and try again." };
      if (legs.some((l) => l.live)) return { ok: false, error: "This boosted combo has closed: a match in it has started." };
      if (tip.max_stake) {
        const r = await sql<{ n: number }>(`SELECT COALESCE(SUM(stake), 0)::bigint AS n FROM ${tableName("bets")} WHERE user_id = $1 AND special_id = $2 AND status <> 'edited'`, [userId, tip.$id]);
        const used = Number(r.rows[0]?.n ?? 0);
        if (used + stake > tip.max_stake) return { ok: false, error: `The most you can stake on this boosted combo is ${naira(tip.max_stake)}${used ? ` (you have ${naira(Math.max(0, tip.max_stake - used))} left)` : ""}.` };
      }
      builderOdds = tip.boost_odds;
      specialId = tip.$id;
    }
    if ((cut || sysK) && legs.some((l) => l.live)) return { ok: false, error: "Flexi Cut and system bets are for matches that haven't started." };

    // A Bet Builder (or boosted combo) is paid at its own price, as if it were one pick.
    const legOdds = legs.map((l) => l.sel.odds);
    const odds = builderOdds ? [builderOdds] : legOdds;
    let freeBet: Row<FreeBetRow> | null = null;
    if (freeBetId) {
      freeBet = await get<FreeBetRow>("free_bets", freeBetId);
      if (!freeBet || freeBet.user_id !== userId || freeBet.status !== "available") return { ok: false, error: "That free bet isn't available any more." };
      if (new Date(freeBet.expires_at).getTime() <= now) return { ok: false, error: "That free bet has expired." };
      if (combinedOdds(odds) < freeBet.min_odds) return { ok: false, error: `This free bet needs total odds of at least ${(freeBet.min_odds / 100).toFixed(2)}.` };
      stake = freeBet.amount;
    }
    const boost = opts.boost && !freeBet && !builderOdds && !cut && !sysK ? boostBps(odds, opts.boostTop) : 0;
    const potential = potentialFor(stake, odds, { free: Boolean(freeBet), boosted: boost > 0, boostTop: opts.boostTop, cut, system: sysK });
    if (potential > limits.maxPayout) {
      return { ok: false, error: `This bet would pay more than the ${naira(limits.maxPayout)} limit. ${freeBet ? "Remove a pick." : "Lower your stake or remove a pick."}` };
    }
    // A group ticket's members were checked against their own limits when they paid in.
    const blocked = opts.group ? null : await rgBetBlock(userId, mode, stake, Boolean(freeBet));
    if (blocked) return { ok: false, error: blocked };

    // Edit Bet: the bet being replaced is checked here, inside the same lock, and cancelled in the same transaction.
    let replaced: { bet: Row<BetRow>; legs: Row<LegRow>[] } | null = null;
    if (opts.replaceBetId) {
      if (freeBet || payer) return { ok: false, error: "Bets placed with a free bet or by an agent can't be edited." };
      const old = await get<BetRow>("bets", opts.replaceBetId);
      if (!old || old.user_id !== userId) return { ok: false, error: "The bet you're editing wasn't found." };
      if (old.status !== "open") return { ok: false, error: "That bet is already settled, so it can't be edited." };
      if (old.free_bet_id || old.placed_by || special(old) || (old.cashed_part ?? 0) > 0) return { ok: false, error: "This bet can't be edited (free bet, agent bet, special bet type or part cashed out)." };
      if (modeOf(old) !== mode) return { ok: false, error: "This bet was placed with a different kind of money, so it can't be edited now." };
      const oldLegs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", old.$id)]);
      const oldFixtures = await getMany<FixtureRow>("fixtures", oldLegs.map((l) => l.fixture_id));
      if (oldLegs.some((l) => l.status !== "open" || !oldFixtures.get(l.fixture_id) || started(oldFixtures.get(l.fixture_id)!, now))) {
        return { ok: false, error: "A match in that bet has already started, so it can't be edited." };
      }
      replaced = { bet: old, legs: oldLegs };
    }
    // Bought insurance: only on a plain accumulator with the member's own money, and not when a promotion already insures it.
    const promoInsured = !freeBet && !payer && !builderOdds && !cut && !sysK && !opts.group ? insuredAmount(stake, odds, opts.insurance) : 0;
    const insureFee = opts.buyInsurance && real && !promoInsured && !freeBet && !payer && !builderOdds && !cut && !sysK && !opts.group && !opts.replaceBetId ? insuranceFee(stake, odds) : null;
    if (opts.buyInsurance && insureFee === null) return { ok: false, error: "Insurance can't be bought on this bet (it needs 3 or more picks, your own money, and isn't offered when it would cost more than half the stake)." };
    if (!freeBet && !opts.group) {
      const balance = (await betBalance(spender, mode)) + (replaced?.bet.stake ?? 0) - (insureFee ?? 0);
      if (balance < stake) return { ok: false, error: real ? `Your wallet balance is ${naira(balance)}, which is less than this stake. Add funds first.` : `Your demo balance is ${naira(balance)}, which is less than this stake.` };
    }
    const insured = insureFee ? stake : promoInsured;
    if (real && (opts.liabilityCap ?? 0) > 0) {
      // A soft cap: it is checked just before the bet is written, so two members betting in the same instant can pass it together.
      const owed = await liabilityBySelection(ids);
      const full = legs.find((l) => (owed.get(l.sel.$id) ?? 0) + potential > opts.liabilityCap!);
      if (full) return { ok: false, error: `We can't take any more on "${full.label}" at this stake right now. Try a smaller stake or a different pick.` };
    }

    // League special: every pick in the promoted league (plain bets with the member's own money).
    const leagueSpecial = !freeBet && !payer && !opts.group && real
      ? (opts.specials ?? []).find((sp) => legs.every((l) => (fixtures.get(l.sel.fixture_id)?.league ?? "").toLowerCase().includes(sp.league.toLowerCase())))
      : undefined;
    const betId = newId();
    const ref = `BET-${randomBytes(4).toString("hex").toUpperCase()}`;
    const at = nowIso();
    const auditRow = audit(`${opts.replaceBetId ? `edited bet ${opts.replaceBetId} into` : "placed bet"} ${ref}${payer ? ` for customer ${userId}` : ""} · ${legs.length} pick${legs.length > 1 ? "s" : ""} · ${freeBet ? "free bet" : "stake"} ${naira(stake)}${boost ? ` · boost ${boost / 100}%` : ""}${insured ? ` · insured ${naira(insured)}` : ""}${real ? "" : " (demo)"}`, ref);
    const what = (specialId ? `Boosted combo, ${legs.length} picks` : builderOdds ? `Bet Builder, ${legs.length} picks` : cut ? `Flexi Cut ${cut}, ${legs.length} picks` : sysK ? `System ${sysK}/${legs.length}, ${systemLines(legs.length, sysK)} lines` : legs.length > 1 ? `Accumulator, ${legs.length} picks` : legs[0]!.label).slice(0, 280);
    const old = replaced?.bet;
    await transact([
      ...(replaced && old
        ? [
            // The old bet is closed and its stake returned (fixed id: it can only be returned once).
            op.update("bets", old.$id, { status: "edited", payout: old.stake, settled_at: at }),
            ...replaced.legs.map((l) => op.update("bet_legs", l.$id, { status: "void" })),
            real
              ? op.create("ledger_entries", `be${old.$id}`, { user_id: userId, wallet: "funding", amount: old.stake, kind: "bet_refund", status: "completed", ref: `${old.ref}-E`, description: `Bet edited · ${old.ref} replaced by ${ref}`, provider: null, created_at: at })
              : op.create("play_entries", `be${old.$id}`, { user_id: userId, amount: old.stake, kind: "refund", ref: `${old.ref}-E`, description: `Bet edited · ${old.ref} replaced by ${ref}`, created_at: at }),
          ]
        : []),
      ...(insureFee ? [op.create("ledger_entries", `if${betId}`, { user_id: userId, wallet: "funding", amount: -insureFee, kind: "insurance_fee", status: "completed", ref: `${ref}-F`, description: `Insurance for ${ref}`, provider: null, created_at: at })] : []),
      ...(opts.group
        ? []
        : freeBet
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
        wallet: mode, user_id: userId, ref, stake, odds: cut || sysK ? Math.max(100, Math.floor((potential * 100) / stake)) : combinedOdds(odds), potential, legs: legs.length, status: "open", payout: null, settled_at: null, created_at: at,
        boost_bps: boost || null, free_bet_id: freeBet?.$id ?? null, placed_by: payer, insured: insured || null, builder_odds: builderOdds,
        cut: cut || null, system_k: sysK || null, special_id: specialId,
        promo_id: leagueSpecial?.id ?? null, promo_bps: leagueSpecial?.bps ?? null,
        group_id: opts.group?.id ?? null, insure_fee: insureFee, copied_from: opts.copied && opts.copied.from !== userId && !opts.group ? opts.copied.from : null, copy_bps: opts.copied && opts.copied.from !== userId && !opts.group ? opts.copied.bps : null,
      }),
      ...legs.map((l) =>
        op.create("bet_legs", newId(), {
          bet_id: betId, user_id: userId, fixture_id: l.sel.fixture_id, selection_id: l.sel.$id, market: l.sel.market, outcome: l.sel.outcome,
          label: l.label.slice(0, 250), odds: l.sel.odds, status: "open", created_at: at, live: l.live,
        }),
      ),
      ...(auditRow ? [auditRow] : []),
    ]);
    return { ok: true, ref, potential, boostBps: boost, insured };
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
  // A Bet Builder's picks were priced together, so the per-pick cash-out sum would be wrong: no cash-out.
  if (bet.status !== "open" || bet.free_bet_id || special(bet)) return null;
  const whole = cashOutValue(bet.stake, legs.map((l) => ({ odds: l.odds, status: l.status, current: current.get(l.$id) })), marginPct, bet.potential);
  // After a partial cash-out only part of the bet is still running, so only that part is offered.
  return whole === null ? null : Math.floor((whole * partOf(bet)) / 10_000) || null;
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
 * Settle an open bet early, all of it or `portion` of what is still running (basis points: 2500 = a quarter). `expected` is the
 * amount the member saw: if the offer has dropped since, nothing happens and the new amount comes back so they can decide again.
 * A partial cash-out pays now and leaves the rest of the bet running; when it settles it pays only the part left.
 */
export async function cashOut(userId: string, betId: string, expected: number, marginPct: number, audit: AuditFn = noAudit, portion = 10_000): Promise<CashOutResult> {
  if (!Number.isInteger(portion) || portion < 1 || portion > 10_000) return { ok: false, error: "Choose how much to cash out." };
  return withLock(`bet:${betId}`, async (): Promise<CashOutResult> => {
    const bet = await get<BetRow>("bets", betId);
    if (!bet || bet.user_id !== userId) return { ok: false, error: "That bet wasn't found." };
    if (bet.status !== "open") return { ok: false, error: "This bet is already settled." };
    if (bet.free_bet_id) return { ok: false, error: "Bets placed with a free bet can't be cashed out." };
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", betId)]);
    const offer = quote(bet, legs, await currentOdds(legs), marginPct);
    if (offer === null) return { ok: false, error: "Cash out isn't available for this bet right now. It comes back when betting on its matches is open." };
    const value = Math.floor((offer * portion) / 10_000);
    if (value < 100) return { ok: false, error: "That part is too small to cash out." };
    if (!Number.isInteger(expected) || value < expected) return { ok: false, value, error: `The cash-out offer changed to ${naira(value)}. Confirm again if you still want it.` };

    const at = nowIso();
    const real = modeOf(bet) === "real";
    const full = portion === 10_000;
    const cashedBefore = bet.cashed_part ?? 0;
    const a = audit(`${full ? "cashed out" : `part cashed out (${portion / 100}% of what was left)`} bet ${bet.ref} for ${naira(value)} (stake ${naira(bet.stake)})${real ? "" : " (demo)"}`, bet.ref);
    // A full cash-out uses the same fixed id as a win, so the final payment is made once; each partial one has its own fixed id.
    const rowId = full ? `bw${betId}` : `bc${betId}${partOf(bet)}`;
    try {
      await transact([
        full
          ? op.update("bets", betId, { status: "cashed", payout: cashedBefore + value, settled_at: at, auto_cashout: null })
          : op.update("bets", betId, { part_bps: Math.floor((partOf(bet) * (10_000 - portion)) / 10_000), cashed_part: cashedBefore + value, auto_cashout: null }),
        ...(full ? legs.filter((l) => l.status === "open").map((l) => op.update("bet_legs", l.$id, { status: "cashed" })) : []),
        real
          ? op.create("ledger_entries", rowId, { user_id: userId, wallet: "funding", amount: value, kind: "bet_cashout", status: "completed", ref: `${bet.ref}-C`, description: `${full ? "Cash out" : "Part cash out"} · ${bet.ref}`, provider: null, created_at: at })
          : op.create("play_entries", rowId, { user_id: userId, amount: value, kind: "cashout", ref: `${bet.ref}-C`, description: `${full ? "Cash out" : "Part cash out"} · ${bet.ref}`, created_at: at }),
        op.create("notifications", newId(), {
          user_id: userId, title: full ? "Bet cashed out" : "Part of your bet cashed out",
          body: `${naira(value)}${real ? "" : " (demo)"} was added to your ${real ? "wallet" : "demo balance"} for bet ${bet.ref}.${full ? "" : " The rest of the bet is still running."}`, read_at: null, created_at: at,
        }),
        ...(a ? [a] : []),
      ]);
    } catch (e) {
      if (isConflict(e)) return { ok: false, error: "This bet was settled a moment ago." };
      throw e;
    }
    return { ok: true, ref: bet.ref, value };
  });
}

/** Ask for the rest of a bet to be cashed out automatically once the offer reaches `target` (kobo). null switches it off. */
export async function setAutoCashOut(userId: string, betId: string, target: number | null): Promise<{ ok: true } | { ok: false; error: string }> {
  const bet = await get<BetRow>("bets", betId);
  if (!bet || bet.user_id !== userId) return { ok: false, error: "That bet wasn't found." };
  if (bet.status !== "open" || bet.free_bet_id) return { ok: false, error: "Auto cash out isn't available for this bet." };
  if (target !== null && (!Number.isInteger(target) || target < 100 || target > bet.potential)) return { ok: false, error: "Set an amount between ₦1 and what the bet can pay." };
  await update("bets", betId, { auto_cashout: target });
  return { ok: true };
}

/** Cash-out switch and margin as an admin set them (read straight from the settings table, so the feed and scripts can use it). */
async function cashOutRules(): Promise<{ on: boolean; margin: number }> {
  const [on, margin] = await Promise.all([get<{ value: string }>("settings", "cashOut"), get<{ value: string }>("settings", "cashOutMargin")]);
  const m = Number(margin?.value);
  return { on: on?.value !== "false", margin: Number.isFinite(m) && m >= 0 && m <= 50 ? m : 10 };
}

/** After a result: the bets that had a pick on this fixture and are still open (their other matches still to play). */
async function runAutoCashOutAfterResult(fixtureId: string) {
  const r = await sql<{ fixture_id: string }>(
    `SELECT DISTINCT o.fixture_id FROM ${tableName("bet_legs")} l JOIN ${tableName("bet_legs")} o ON o.bet_id = l.bet_id JOIN ${tableName("bets")} b ON b.id = l.bet_id
     WHERE l.fixture_id = $1 AND o.status = 'open' AND b.status = 'open' AND b.auto_cashout IS NOT NULL`,
    [fixtureId],
  ).catch(() => ({ rows: [] as { fixture_id: string }[] }));
  for (const x of r.rows) await runAutoCashOut(x.fixture_id);
}

/**
 * Auto cash out: after the odds or a result on a fixture change, cash out every open bet on it whose member set a target that the
 * offer has now reached. Never throws: a failure here must not break the change that triggered it.
 */
export async function runAutoCashOut(fixtureId: string): Promise<number> {
  try {
    const rules = await cashOutRules();
    if (!rules.on) return 0;
    const r = await sql<{ bet_id: string }>(
      `SELECT DISTINCT l.bet_id FROM ${tableName("bet_legs")} l JOIN ${tableName("bets")} b ON b.id = l.bet_id WHERE l.fixture_id = $1 AND b.status = 'open' AND b.auto_cashout IS NOT NULL`,
      [fixtureId],
    );
    let done = 0;
    for (const { bet_id } of r.rows) {
      const bet = await get<BetRow>("bets", bet_id);
      if (!bet || !bet.auto_cashout) continue;
      const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", bet_id)]);
      const offer = quote(bet, legs, await currentOdds(legs), rules.margin);
      if (offer !== null && offer >= bet.auto_cashout) {
        const res = await cashOut(bet.user_id, bet_id, offer, rules.margin, (action, target) => op.create("audit_log", newId(), { actor_id: null, actor_label: "System", action: `auto cash out: ${action}`.slice(0, 1000), target, reason: null, ip: null, created_at: nowIso() }));
        if (res.ok) done++;
      }
    }
    return done;
  } catch (e) {
    console.error("[auto cash out] failed", e);
    return 0;
  }
}

// ---------- Booking codes ----------

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(randomBytes(6), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
export const BOOKING_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** Save a set of picks under a short code anyone can load into their own slip. No money moves and no odds are locked. */
/** `dailyCap` false: no per-creator daily limit (codes the site makes on a member's behalf, e.g. copies of a tipster's bet). */
export async function createBooking(userId: string, selectionIds: string[], dailyCap = true): Promise<{ ok: true; code: string } | { ok: false; error: string }> {
  const ids = [...new Set(selectionIds.map(String))];
  if (ids.length < 1 || ids.length > MAX_LEGS || ids.length !== selectionIds.length) return { ok: false, error: `A booking code holds 1 to ${MAX_LEGS} different picks.` };
  const sels = await getMany<SelectionRow>("selections", ids);
  if (sels.size !== ids.length) return { ok: false, error: "One of your picks is no longer offered. Remove it and try again." };
  const fixtures = await getMany<FixtureRow>("fixtures", [...sels.values()].map((s) => s.fixture_id));
  if (new Set([...sels.values()].map((s) => s.fixture_id)).size !== ids.length) return { ok: false, error: "You can only have one pick per match." };
  if ([...sels.values()].some((s) => s.status !== "open" || !fixtures.get(s.fixture_id) || !takingBets(fixtures.get(s.fixture_id)!))) return { ok: false, error: "Betting has closed on one of your picks. Remove it and try again." };
  const today = await sql<{ n: number }>(`SELECT COUNT(*)::bigint AS n FROM ${tableName("bookings")} WHERE created_by = $1 AND created_at > $2`, [userId, new Date(Date.now() - 86_400_000).toISOString()]);
  if (dailyCap && Number(today.rows[0]?.n ?? 0) >= 50) return { ok: false, error: "You've made a lot of booking codes today. Please try again tomorrow." };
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
  /** No first-half markets: for leagues whose results arrive without a half-time score (they could only ever be voided). */
  noHalf?: boolean;
  /** Created with betting closed: a tips-only match, whose result arrives too late to hold anyone's stake for. */
  closed?: boolean;
};

/** Create a fixture and its prices. `odds` keys are "market:outcome" (e.g. "1x2:home", "ou25:over"); see checkPrices for the rules. */
export async function createFixture(f: NewFixture, audit: AuditFn = noAudit): Promise<string> {
  const checked = checkPrices(f.sport, f.odds);
  if ("error" in checked) throw new Error(checked.error);
  const main = mainMarket(f.sport);
  if (!Object.keys(checked.prices).some((k) => k.startsWith(`${main}:`))) throw new Error(`A ${f.sport} fixture needs ${main === "1x2" ? "match result" : "winner"} odds.`);
  const id = newId();
  // Football: every match also gets the full set of markets (goal lines, both teams / each team to score, odd-even,
  // handicaps, correct score), priced from its own result odds; markets given in `odds` always win.
  const derived = f.sport === "Football" ? deriveFootballPrices(checked.prices, footballOutcomes) : {};
  if (f.noHalf) for (const k of Object.keys(derived)) if (HALF_MARKETS.includes(k.split(":")[0]!)) delete derived[k];
  const prices = f.sport === "Football" ? { ...derived, ...checked.prices } : checked.prices;
  const ops: Op[] = [
    op.create("fixtures", id, {
      sport: f.sport, league: f.league, home: f.home, away: f.away, starts_at: f.startsAt, status: f.closed ? "closed" : "open", home_score: null, away_score: null,
      featured: false, created_by: f.createdBy ?? null, settled_at: null, created_at: nowIso(), in_play: false, ext_id: f.extId ?? null, odds_at: f.extId ? nowIso() : null,
    }),
  ];
  for (const [k, odds] of Object.entries(prices)) {
    const [market, outcome] = k.split(":") as [string, string];
    ops.push(op.create("selections", selectionId(id, market, outcome), { fixture_id: id, market, outcome, odds, status: "open" }));
  }
  const a = audit(`created fixture ${f.home} v ${f.away} (${f.league})`, id);
  if (a) ops.push(a);
  await transact(ops);
  openFixturesChanged();
  await notifyFavourites({ home: f.home, away: f.away, league: f.league, startsAt: f.startsAt });
  return id;
}

const footballOutcomes = (market: string) => outcomesOf(market, "Football").map((o) => o.key);

/**
 * Football matches already on offer that don't have the full set of markets yet get them (once: a match that has the odd/even
 * market is done). Pre-match only, priced from the match's current result odds. Returns how many matches were filled.
 */
export async function fillFootballMarkets(now = Date.now(), onlyId?: string): Promise<number> {
  const fx = await listAll<FixtureRow>("fixtures", [
    ...(onlyId ? [Q.equal("$id", onlyId)] : []),
    Q.equal("status", "open"), Q.equal("sport", "Football"), Q.gt("starts_at", new Date(now + 10 * 60_000).toISOString()), Q.limit(300),
  ]);
  if (!fx.length) return 0;
  const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fx.map((f) => f.$id)), Q.limit(50_000)]);
  const by = new Map<string, SelectionRow[]>();
  for (const s of sels) (by.get(s.fixture_id) ?? by.set(s.fixture_id, []).get(s.fixture_id)!).push(s);
  let n = 0;
  for (const f of fx) {
    const mine = by.get(f.$id) ?? [];
    if (mine.some((s) => s.market === "oe")) continue;
    const prices: Record<string, number> = {};
    for (const s of mine) if (s.status === "open" && s.odds > 100) prices[`${s.market}:${s.outcome}`] = s.odds;
    const add = deriveFootballPrices(prices, footballOutcomes);
    const ops = Object.entries(add).map(([k, odds]) => {
      const [market, outcome] = k.split(":") as [string, string];
      return op.create("selections", selectionId(f.$id, market, outcome), { fixture_id: f.$id, market, outcome, odds, status: "open" });
    });
    if (!ops.length) continue;
    try {
      await transact(ops);
      openFixturesChanged();
      n++;
    } catch (e) {
      if (!isConflict(e)) throw e;
    }
  }
  return n;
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
    openFixturesChanged();
    await runAutoCashOut(fixtureId);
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
    openFixturesChanged();
    if (open) await runAutoCashOut(fixtureId);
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
    openFixturesChanged();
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
    openFixturesChanged();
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
    let outcome = bet.status === "open" ? betOutcome(bet.stake, after, kindOf(bet, legs.map((l) => l.odds)), bet.potential) : null;
    // Acca insurance: an insured bet with exactly one losing pick waits for the rest; if they all come in, it pays the insurance.
    const lostLegs = after.filter((l) => l.status === "lost").length;
    if (outcome?.status === "lost" && (bet.insured ?? 0) > 0 && lostLegs === 1 && after.some((l) => l.status === "open")) outcome = null;
    const insurancePay = outcome?.status === "lost" && lostLegs === 1 ? (bet.insured ?? 0) : 0;
    // After partial cash-outs only part of the bet is still running, so only that part is paid.
    if (outcome) outcome = { ...outcome, payout: Math.floor((outcome.payout * partOf(bet)) / 10_000) };
    let state: "paid" | "lost" | "refunded" | "waiting" = "waiting";
    if (outcome) {
      const at = nowIso();
      ops.push(op.update("bets", leg.bet_id, { status: outcome.status, payout: outcome.payout + (bet.cashed_part ?? 0), settled_at: at }));
      const real = modeOf(bet) === "real";
      if (bet.group_id && outcome.status === "lost") ops.push(op.update("group_tickets", bet.group_id, { status: "lost" }));
      if (insurancePay > 0 && bet.insure_fee && real) {
        // Insurance the member bought: the stake back in cash. Fixed id: paid once.
        ops.push(op.create("ledger_entries", `bi${leg.bet_id}`, { user_id: bet.user_id, wallet: "funding", amount: insurancePay, kind: "bet_refund", status: "completed", ref: `${bet.ref}-I`, description: `Insurance paid · ${bet.ref}`, provider: null, created_at: at }));
      } else if (insurancePay > 0) {
        // Real money: the insurance is a free bet (min odds 1.50, 7 days); demo: play money. Fixed ids: paid once.
        if (real) ops.push(...freeBetOps({ userId: bet.user_id, amount: insurancePay, minOdds: 150, days: 7, source: "promo", note: `Acca insurance · ${bet.ref}` }, `fbi${leg.bet_id}`));
        else ops.push(op.create("play_entries", `bi${leg.bet_id}`, { user_id: bet.user_id, amount: insurancePay, kind: "insurance", ref: `${bet.ref}-I`, description: `Acca insurance · ${bet.ref}`, created_at: at }));
      }
      // A league special was running: the win earns its extra share of the profit, paid by the site.
      if (real && outcome.status === "won" && bet.promo_bps && outcome.payout > bet.stake) {
        const bonus = Math.floor(((outcome.payout - bet.stake) * bet.promo_bps) / 10_000);
        if (bonus > 0) {
          ops.push(
            op.create("ledger_entries", `pb${leg.bet_id}`, { user_id: bet.user_id, wallet: "funding", amount: bonus, kind: "promo_bonus", status: "completed", ref: `${bet.ref}-P`, description: `Special bonus · ${bet.ref}`, provider: "promo", created_at: at }),
            op.create("notifications", newId(), { user_id: bet.user_id, title: "Special bonus paid!", body: `Your winning bet ${bet.ref} earned an extra ${naira(bonus)} from the special. It's in your wallet.`, read_at: null, created_at: at }),
          );
        }
      }
      // A tipster whose bet was copied earns a share of the profit when the copy wins (paid by the site, not the member).
      if (real && outcome.status === "won" && bet.copied_from && bet.copy_bps && outcome.payout > bet.stake) {
        const share = Math.floor(((outcome.payout - bet.stake) * bet.copy_bps) / 10_000);
        if (share > 0) {
          ops.push(
            op.create("ledger_entries", `tq${leg.bet_id}`, { user_id: bet.copied_from, wallet: "funding", amount: share, kind: "tipster_share", status: "completed", ref: `${bet.ref}-T`, description: `Tipster share · a follower won with your picks`, provider: null, created_at: at }),
            op.create("notifications", newId(), { user_id: bet.copied_from, title: "You earned a tipster share", body: `A follower won with your picks. ${naira(share)} was added to your wallet.`, read_at: null, created_at: at }),
          );
        }
      }
      if (outcome.payout > 0 && bet.group_id && real) {
        // Group ticket: the payout is split between the members by what each paid in (the organiser gets any kobo left over).
        const shares = await listAll<{ user_id: string; amount: number }>("group_shares", [Q.equal("ticket_id", bet.group_id), Q.asc("created_at")]);
        const pool = shares.reduce((s, x) => s + x.amount, 0) || 1;
        let given = 0;
        const parts = shares.map((x) => {
          const v = Math.floor((outcome!.payout * x.amount) / pool);
          given += v;
          return { user: x.user_id, v };
        });
        const owner = parts.find((x) => x.user === bet.user_id) ?? parts[0];
        if (owner) owner.v += outcome.payout - given;
        parts.forEach((x, i) => {
          if (x.v <= 0) return;
          ops.push(op.create("ledger_entries", `bw${leg.bet_id}g${i}`, { user_id: x.user, wallet: "funding", amount: x.v, kind: outcome!.status === "void" ? "bet_refund" : "bet_win", status: "completed", ref: `${bet.ref}-W${i}`, description: `${outcome!.status === "void" ? "Group ticket refund" : "Group ticket winnings"} · ${bet.ref}`, provider: null, created_at: at }));
          if (x.user !== bet.user_id) ops.push(op.create("notifications", newId(), { user_id: x.user, title: outcome!.status === "void" ? "Group ticket cancelled" : "Your group ticket won!", body: `${naira(x.v)} from group ticket ${bet.ref} was added to your wallet.`, read_at: null, created_at: at }));
        });
        ops.push(op.update("group_tickets", bet.group_id, { status: outcome.status === "void" ? "refunded" : "won" }));
      } else if (outcome.payout > 0) {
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
          outcome.status === "lost" ? `Bet ${bet.ref} did not win.${insurancePay > 0 ? ` Only one pick let you down, so acca insurance gives you ${naira(insurancePay)}${real ? " as a free bet" : " (demo)"}.` : ""}`
          : outcome.status === "void" && bet.free_bet_id ? `Bet ${bet.ref} was cancelled. Your free bet is available again.`
          : bet.group_id && real ? `Group ticket ${bet.ref} paid ${naira(outcome.payout)}, shared between its members by what each paid in. Your share is in your wallet.`
          : real ? `${naira(outcome.payout)} was added to your wallet for bet ${bet.ref}.` : `${naira(outcome.payout)} (demo) was added to your demo balance for bet ${bet.ref}.`,
        read_at: null, created_at: at,
      }));
      state = outcome.status === "won" ? "paid" : outcome.status === "void" ? "refunded" : "lost";
    }
    if (ops.length === 0) return "waiting";
    try {
      await transact(ops);
      openFixturesChanged();
    } catch (e) {
      // The fixed payout id already exists: this bet was settled by an earlier run. Nothing more to do.
      if (isConflict(e)) return "waiting";
      throw e;
    }
    return state;
  });
}

/** Decide every open pick on a fixture; a pick `decide` returns null for stays open (event markets wait for their data). */
async function sweepLegs(fixtureId: string, decide: (leg: Row<LegRow>) => LegResult | null) {
  const open = await listAll<LegRow>("bet_legs", [Q.equal("fixture_id", fixtureId), Q.equal("status", "open")]);
  const tally = { legs: 0, paid: 0, lost: 0, refunded: 0 };
  for (const leg of open) {
    const result = decide(leg);
    if (result === null) continue;
    tally.legs++;
    const r = await settleLeg(leg, result);
    if (r !== "waiting") tally[r]++;
  }
  return tally;
}

/**
 * Settle the event-market picks (goalscorer, bookings, cards) of a fixture whose events are known. `decide` gets the market and
 * outcome. Safe to repeat: only open selections and picks are touched.
 */
export async function settleEventLegs(fixtureId: string, decide: (market: string, outcome: string) => LegResult) {
  return withLock(`fixture:${fixtureId}`, async () => {
    const sels = (await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId), Q.equal("status", "open")])).filter((s) => isEventMarket(s.market));
    if (sels.length) await transact(sels.map((s) => op.update("selections", s.$id, { status: decide(s.market, s.outcome) })));
    return sweepLegs(fixtureId, (leg) => (isEventMarket(leg.market) ? decide(leg.market, leg.outcome) : null));
  });
}

const scoreOk = (n: number) => Number.isInteger(n) && n >= 0 && n <= 999;

/**
 * Enter the final score (and the half-time score when the fixture has first-half markets) and pay out. Safe to run again with
 * the same score (it only finishes whatever is still open), so a crash halfway through loses nothing. A different score on an
 * already-settled fixture is refused.
 */
export async function settleFixture(fixtureId: string, home: number, away: number, audit: AuditFn = noAudit, ht: HalfTime = null, voidHalf = false): Promise<AdminResult> {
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
      // Without a half-time score the first-half markets can't be decided. The automatic feeds (voidHalf) settle the match anyway
      // and those markets are voided (stakes back); a hand-entered result must include the half-time score instead.
      if (!half && !voidHalf && sels.some((s) => HALF_FAMILIES.includes(parseMarket(s.market)?.family as Family))) return { ok: false, error: "This match has first-half bets, so enter the half-time score too." };
      const a = audit(`settled ${f.home} v ${f.away} at ${home}–${away}${half ? ` (half time ${half.home}–${half.away})` : ""}`, fixtureId);
      await transact([
        op.update("fixtures", fixtureId, { status: "settled", home_score: home, away_score: away, ht_home: half?.home ?? null, ht_away: half?.away ?? null, settled_at: nowIso() }),
        // Event markets (goalscorer, bookings, cards) stay open until their match data is in (playerstats.ts).
        ...sels.filter((s) => !isEventMarket(s.market)).map((s) => op.update("selections", s.$id, { status: resolveOutcome(s.market, s.outcome, home, away, half) })),
        ...(a ? [a] : []),
      ]);
      openFixturesChanged();
    }
    const t = await sweepLegs(fixtureId, (leg) => (isEventMarket(leg.market) ? null : resolveOutcome(leg.market, leg.outcome, home, away, half)));
    // Accumulators still running on other matches may now have reached their auto cash-out target.
    await runAutoCashOutAfterResult(fixtureId);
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
      openFixturesChanged();
    }
    const t = await sweepLegs(fixtureId, () => "void");
    return { ok: true, message: `Cancelled. ${t.legs} pick${t.legs === 1 ? "" : "s"} made void, ${t.refunded} bet${t.refunded === 1 ? "" : "s"} refunded.` };
  });
}

/**
 * Undo a cancellation made by mistake. Only when nobody had a bet on the match (no money moved when it was cancelled):
 * the match is reopened with its prices; one that has already kicked off is left with betting stopped, so its result comes
 * in automatically (the free feed), and one still to come can take bets again.
 */
export async function undoVoid(fixtureId: string, audit: AuditFn = noAudit): Promise<AdminResult> {
  return withLock(`fixture:${fixtureId}`, async (): Promise<AdminResult> => {
    const f = await get<FixtureRow>("fixtures", fixtureId);
    if (!f) return { ok: false, error: "That fixture no longer exists." };
    if (f.status !== "void") return { ok: false, error: "This fixture isn't cancelled." };
    const legs = await listAll<LegRow>("bet_legs", [Q.equal("fixture_id", fixtureId), Q.select([]), Q.limit(1)]);
    if (legs.length) return { ok: false, error: "Bets on this match were refunded when it was cancelled, so it can't be undone (that would take money back from members)." };
    const sels = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", fixtureId)]);
    const upcoming = new Date(f.starts_at).getTime() > Date.now() + 5 * 60_000;
    const a = audit(`undid the cancellation of ${f.home} v ${f.away} (no bets were on it)`, fixtureId);
    await transact([
      op.update("fixtures", fixtureId, { status: upcoming ? "open" : "closed", settled_at: null }),
      ...sels.map((s) => op.update("selections", s.$id, { status: "open" })),
      ...(a ? [a] : []),
    ]);
    openFixturesChanged();
    return { ok: true, message: upcoming ? "Cancellation undone: the match is taking bets again." : "Cancellation undone. Its result will come in automatically from the results feed; if no result can be found it is called off again." };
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
  return rows.filter(isDemoFixture);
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
  /** Live video player address (admin-set), or null. */
  stream: string | null;
  prices: Record<string, { id: string; odds: number; status: string }>;
};

async function withPrices(rows: Row<FixtureRow>[]): Promise<FixtureView[]> {
  const sels = rows.length ? await listAll<SelectionRow>("selections", [Q.equal("fixture_id", rows.map((r) => r.$id))]) : [];
  const now = Date.now();
  return rows.map((f) => ({
    id: f.$id, sport: f.sport, league: f.league, home: f.home, away: f.away, startsAt: f.starts_at, status: f.status, homeScore: f.home_score, awayScore: f.away_score,
    inPlay: Boolean(f.in_play), live: started(f, now), liveHome: f.live_home ?? null, liveAway: f.live_away ?? null, liveNote: f.live_note ?? null, stream: f.stream_url ?? null,
    prices: Object.fromEntries(sels.filter((s) => s.fixture_id === f.$id).map((s) => [`${s.market}:${s.outcome}`, { id: s.$id, odds: s.odds, status: s.status }])),
  }));
}

/** Fixtures members can bet on right now: open, and either not started or live. Live matches first, then soonest first. */
/**
 * Fixtures members can bet on right now. The same for everyone, so it is shared for a few seconds between requests (the home
 * page, the sportsbook and the APIs all read it); any change to a fixture clears it at once (openFixturesChanged). Bets are
 * always checked against the latest prices when placed, so a cached list can never take a stale price.
 */
export const listOpenFixtures = (): Promise<FixtureView[]> => ttl("openFixtures", 8_000, loadOpenFixtures);
export const openFixturesChanged = () => forget("openFixtures");

async function loadOpenFixtures(): Promise<FixtureView[]> {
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
  /** The bet's type when it isn't a plain single or accumulator ("Flexi Cut 1", "System 2/4", "Boosted combo", "Bet Builder"). */
  kind: string | null;
  /** Acca insurance amount (0 = none), share still running after part cash-outs (bps), paid so far by them, auto cash-out target. */
  insured: number; partBps: number; cashedPart: number; autoCashout: number | null;
  /** Edit Bet is possible: open, own money, nothing cashed, and no match in it has started. */
  editable: boolean;
  legs: { label: string; odds: number; status: string; selectionId: string; live: boolean }[];
};

/** A member's bets, newest first. With mode "real", old demo (play-money) bets are left out. */
export async function listBets(userId: string, limit = 50, mode?: BetMode): Promise<BetView[]> {
  const { rows } = await list<BetRow>("bets", [Q.equal("user_id", userId), ...(mode === "real" ? [Q.equal("wallet", "real")] : []), Q.desc("created_at"), Q.limit(limit)]);
  const legs = rows.length ? await listAll<LegRow>("bet_legs", [Q.equal("bet_id", rows.map((b) => b.$id)), Q.asc("created_at")]) : [];
  const openLegs = legs.filter((l) => l.status === "open");
  const fixtures = await getMany<FixtureRow>("fixtures", openLegs.map((l) => l.fixture_id));
  const now = Date.now();
  return rows.map((b) => ({
    mode: modeOf(b), id: b.$id, ref: b.ref, stake: b.stake, odds: b.odds, potential: b.potential, status: b.status, payout: b.payout, createdAt: b.created_at,
    boostBps: b.boost_bps ?? 0, freeBet: Boolean(b.free_bet_id),
    kind: b.cut ? `Flexi Cut ${b.cut}` : b.system_k ? `System ${b.system_k}/${b.legs} · ${systemLines(b.legs, b.system_k)} lines` : b.special_id ? "Boosted combo" : b.builder_odds ? "Bet Builder" : null,
    insured: b.insured ?? 0, partBps: partOf(b), cashedPart: b.cashed_part ?? 0, autoCashout: b.auto_cashout ?? null,
    editable:
      b.status === "open" && !b.free_bet_id && !b.placed_by && !(b.cashed_part ?? 0) && !special(b) &&
      legs.filter((l) => l.bet_id === b.$id).every((l) => l.status === "open" && fixtures.get(l.fixture_id) !== undefined && !started(fixtures.get(l.fixture_id)!, now)),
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

/** A member's own bet ready to edit in the slip: its picks (fixture id → "market:outcome") and stake. Null if it can't be edited. */
export async function editableBet(userId: string, betId: string): Promise<{ id: string; ref: string; stake: number; picks: Record<string, string> } | null> {
  const bet = await get<BetRow>("bets", betId);
  if (!bet || bet.user_id !== userId || bet.status !== "open" || bet.free_bet_id || bet.placed_by || special(bet) || (bet.cashed_part ?? 0) > 0) return null;
  const legs = await listAll<LegRow>("bet_legs", [Q.equal("bet_id", betId)]);
  const fixtures = await getMany<FixtureRow>("fixtures", legs.map((l) => l.fixture_id));
  const now = Date.now();
  if (legs.some((l) => l.status !== "open" || !fixtures.get(l.fixture_id) || started(fixtures.get(l.fixture_id)!, now))) return null;
  return { id: bet.$id, ref: bet.ref, stake: bet.stake, picks: Object.fromEntries(legs.map((l) => [l.fixture_id, `${l.market}:${l.outcome}`])) };
}

/** "Hot right now": the picks most real-money bets were placed on in the last 24 hours, on matches that haven't started yet. */
export async function hotPicks(limit = 10, minBets = 2): Promise<{ fixtureId: string; key: string; label: string; match: string; bets: number }[]> {
  const r = await sql<{ fixture_id: string; market: string; outcome: string; label: string; n: number }>(
    `SELECT l.fixture_id, l.market, l.outcome, MIN(l.label) AS label, COUNT(DISTINCT b.id)::bigint AS n
       FROM ${tableName("bet_legs")} l JOIN ${tableName("bets")} b ON b.id = l.bet_id JOIN ${tableName("fixtures")} f ON f.id = l.fixture_id
      WHERE b.wallet = 'real' AND b.status <> 'edited' AND b.created_at > $1 AND f.status = 'open' AND f.starts_at > $2
      GROUP BY l.fixture_id, l.market, l.outcome HAVING COUNT(DISTINCT b.id) >= $3 ORDER BY n DESC LIMIT ${Math.max(1, Math.min(30, limit))}`,
    [new Date(Date.now() - 86_400_000).toISOString(), new Date().toISOString(), minBets],
  );
  return r.rows.map((x) => {
    const at = x.label.indexOf(": ");
    return { fixtureId: x.fixture_id, key: `${x.market}:${x.outcome}`, match: at > 0 ? x.label.slice(0, at) : "", label: at > 0 ? x.label.slice(at + 2) : x.label, bets: Number(x.n) };
  });
}

/** Set or remove a fixture's live video (an embeddable player address, see lib/stream.ts). */
export async function setStream(fixtureId: string, url: string | null, audit: AuditFn = noAudit): Promise<AdminResult> {
  const f = await get<FixtureRow>("fixtures", fixtureId);
  if (!f) return { ok: false, error: "That fixture no longer exists." };
  const a = audit(url ? `set the live stream for ${f.home} v ${f.away}` : `removed the live stream from ${f.home} v ${f.away}`, fixtureId);
  await transact([op.update("fixtures", fixtureId, { stream_url: url }), ...(a ? [a] : [])]);
  openFixturesChanged();
  return { ok: true, message: url ? "Live stream saved. Members see it on the match page." : "Live stream removed." };
}
