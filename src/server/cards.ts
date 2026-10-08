/**
 * Card games: Hi-Lo and Blackjack. Real money only (Funding wallet). Cards come from node:crypto, one at a time from an endless
 * shoe, and are drawn only when needed, so no secret card sits in the database ahead of play (Blackjack's dealer hole card is
 * drawn when the dealer plays). One game of each kind open per member; every move runs under the game's lock, and winnings use
 * fixed row ids, so nothing is paid twice.
 *
 * Hi-Lo: guess whether the next card is higher-or-same or lower-or-same; each right guess raises the multiplier (97% of the fair
 * odds of the whole run). Cash out any time after one right guess; a wrong guess loses the stake. You may skip a card.
 * Blackjack: dealer hits soft 17, blackjack pays 3 to 2, double on the first two cards, no splits.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomInt } from "node:crypto";
import { first, get, list, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { precheck, ref } from "./games.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { deal, handTotal, newDeck, playable, playerMove, WHOT_PAYOUT, type Shape, type WCard, type WOutcome, type WState } from "../lib/whot.ts";
import { formatMult, handValue, hiloChance, hiloMultiplier, isBlackjack, PENALTY_KICKS, penaltyMultiplier, pokerHand, pokerMultiplier, type Card } from "../lib/games.ts";

type GameKind = "hilo" | "blackjack" | "penalty" | "poker" | "whot";
type Row0 = { user_id: string; game: GameKind; stake: number; state: string; status: string; mult: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };
type HiloState = { card: Card; steps: { from: number; guess: "hi" | "lo"; to: number }[]; skips: number };
type BjState = { player: Card[]; dealer: Card[]; doubled: boolean };

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const draw = (): Card => ({ r: randomInt(1, 14), s: randomInt(0, 4) });
const NAME: Record<GameKind, string> = { hilo: "Hi-Lo", blackjack: "Blackjack", penalty: "Penalty Shootout", poker: "Video Poker", whot: "Naija Whot!" };

export type HiloView = { id: string; ref: string; stake: number; status: string; card: Card; steps: HiloState["steps"]; mult: number; payout: number | null; skipsLeft: number; chances: { hi: number; lo: number } };
export type BjView = { id: string; ref: string; stake: number; status: string; player: Card[]; dealer: Card[]; hidden: boolean; playerTotal: number; dealerTotal: number | null; canDouble: boolean; payout: number | null };
export type CardResult<V> = { ok: false; error: string } | { ok: true; game: V; balance: number };

const MAX_SKIPS = 5;
function hiloView(g: Row<Row0>): HiloView {
  const st = JSON.parse(g.state) as HiloState;
  const right = st.steps.filter((x) => x.guess === "hi" ? x.to >= x.from : x.to <= x.from);
  return {
    id: g.$id, ref: g.ref, stake: g.stake, status: g.status, card: st.card, steps: st.steps,
    mult: g.status === "open" ? (right.length ? hiloMultiplier(right) : 0) : (g.mult ?? 0),
    payout: g.payout, skipsLeft: MAX_SKIPS - st.skips,
    chances: { hi: hiloChance(st.card.r, "hi"), lo: hiloChance(st.card.r, "lo") },
  };
}
function bjView(g: Row<Row0>): BjView {
  const st = JSON.parse(g.state) as BjState;
  const open = g.status === "open";
  return {
    id: g.$id, ref: g.ref, stake: g.stake, status: g.status, player: st.player, dealer: st.dealer, hidden: open,
    playerTotal: handValue(st.player).total, dealerTotal: open ? null : handValue(st.dealer).total,
    canDouble: open && st.player.length === 2 && !st.doubled, payout: g.payout,
  };
}

const openGame = (userId: string, game: GameKind) => first<Row0>("card_games", [Q.equal("user_id", userId), Q.equal("game", game), Q.equal("status", "open")]);

/** The member's open game, or their last one. */
export async function lastCardGame(userId: string, game: "hilo"): Promise<HiloView | null>;
export async function lastCardGame(userId: string, game: "blackjack"): Promise<BjView | null>;
export async function lastCardGame(userId: string, game: "penalty"): Promise<PenaltyView | null>;
export async function lastCardGame(userId: string, game: "poker"): Promise<PokerView | null>;
export async function lastCardGame(userId: string, game: "whot"): Promise<WhotView | null>;
export async function lastCardGame(userId: string, game: GameKind): Promise<HiloView | BjView | PenaltyView | PokerView | WhotView | null> {
  const g = (await list<Row0>("card_games", [Q.equal("user_id", userId), Q.equal("game", game), Q.desc("created_at"), Q.limit(1)])).rows[0];
  return g ? (game === "hilo" ? hiloView(g) : game === "penalty" ? penaltyView(g) : game === "poker" ? pokerView(g) : game === "whot" ? whotView(g) : bjView(g)) : null;
}

/** Take the stake and open a game with its first state. */
async function start(userId: string, game: GameKind, stake: number, state: object, limits: BetLimits, audit?: AuditFn): Promise<{ ok: false; error: string } | { ok: true; id: string; balance: number }> {
  const blocked = await precheck(userId, stake, limits);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async () => {
    if (await openGame(userId, game)) return { ok: false as const, error: "Finish your game in progress first." };
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false as const, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
    const id = newId();
    const r = game === "whot" ? `WHT-${randomInt(0x10000000, 0xffffffff).toString(16).toUpperCase()}` : ref(game);
    const at = nowIso();
    const a = audit?.(`started ${NAME[game]} ${r} · stake ${naira(stake)}`, r);
    await transact([
      op.create("card_games", id, { user_id: userId, game, stake, state: JSON.stringify(state), status: "open", mult: null, payout: null, ref: r, created_at: at, settled_at: null }),
      op.create("ledger_entries", `cs${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref: r, description: `${NAME[game]} stake`, provider: "games", created_at: at }),
      ...(a ? [a] : []),
    ]);
    return { ok: true as const, id, balance: balance - stake };
  });
}

/** Finish a game: status, and the payout (stake × mult, capped) with a fixed row id. */
function finishOps(g: Row<Row0>, status: string, mult: number, state: object, limits: BetLimits, label: string): Op[] {
  const payout = mult > 0 ? Math.min(Math.floor((g.stake * mult) / 100), limits.maxPayout) : 0;
  const at = nowIso();
  return [
    // One update of the game row (stake included, for a double): two updates of the same row in one save are refused.
    op.update("card_games", g.$id, { stake: g.stake, status, mult, payout, state: JSON.stringify(state), settled_at: at }),
    ...(payout > 0
      ? [op.create("ledger_entries", `cw${g.$id}`, { user_id: g.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${g.ref}-W`, description: `${NAME[g.game]} ${label}`, provider: "games", created_at: at })]
      : []),
  ];
}
/** Every move runs under the game's lock after checking it is still open, so a refused save is a real fault: let it show. */
const commit = (ops: Op[]) => transact(ops);

// ---------- Hi-Lo ----------

export async function startHilo(userId: string, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<CardResult<HiloView>> {
  const s = await start(userId, "hilo", stake, { card: draw(), steps: [], skips: 0 } satisfies HiloState, limits, audit);
  if (!s.ok) return s;
  return { ok: true, game: hiloView((await get<Row0>("card_games", s.id))!), balance: s.balance };
}

/** Guess "hi" or "lo", skip the card, or cash out. */
export async function hiloMove(userId: string, move: "hi" | "lo" | "skip" | "cash", limits: BetLimits = DEFAULT_LIMITS): Promise<CardResult<HiloView>> {
  const open = await openGame(userId, "hilo");
  if (!open) return { ok: false, error: "Start a game first." };
  return withLock(`cards:${open.$id}`, async (): Promise<CardResult<HiloView>> => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This game is over." };
    const st = JSON.parse(g.state) as HiloState;
    const right = st.steps.length;
    if (move === "cash") {
      if (!right) return { ok: false, error: "Make at least one right guess first." };
      const m = hiloMultiplier(st.steps);
      await commit(finishOps(g, "won", m, st, limits, `cash-out at ${formatMult(m)}`));
    } else if (move === "skip") {
      if (st.skips >= MAX_SKIPS) return { ok: false, error: `You can skip ${MAX_SKIPS} cards a game.` };
      await commit([op.update("card_games", g.$id, { state: JSON.stringify({ ...st, card: draw(), skips: st.skips + 1 }) })]);
    } else {
      const next = draw();
      const ok = move === "hi" ? next.r >= st.card.r : next.r <= st.card.r;
      const steps = [...st.steps, { from: st.card.r, guess: move, to: next.r }];
      const nst: HiloState = { ...st, card: next, steps: ok ? steps : st.steps };
      if (ok) await commit([op.update("card_games", g.$id, { state: JSON.stringify(nst) })]);
      // A wrong guess: keep the losing card on show.
      else await commit(finishOps(g, "lost", 0, { ...nst, card: next }, limits, "lost"));
    }
    return { ok: true, game: hiloView((await get<Row0>("card_games", g.$id))!), balance: await betBalance(userId, "real") };
  });
}

// ---------- Blackjack ----------

/** Dealer draws to 17, hitting soft 17. */
function dealerPlays(dealer: Card[]): Card[] {
  const d = [...dealer];
  for (;;) {
    const v = handValue(d);
    if (v.total > 17 || (v.total === 17 && !v.soft)) return d;
    d.push(draw());
  }
}
/** Settle a finished hand: x100 multiplier on the (possibly doubled) stake. */
function outcome(player: Card[], dealer: Card[]): { status: string; mult: number; label: string } {
  const p = handValue(player).total, d = handValue(dealer).total;
  const pbj = isBlackjack(player), dbj = isBlackjack(dealer);
  if (pbj && dbj) return { status: "push", mult: 100, label: "push (both blackjack)" };
  if (pbj) return { status: "won", mult: 250, label: "blackjack pays 3 to 2" };
  if (p > 21) return { status: "lost", mult: 0, label: "bust" };
  if (dbj) return { status: "lost", mult: 0, label: "dealer blackjack" };
  if (d > 21 || p > d) return { status: "won", mult: 200, label: "win" };
  if (p === d) return { status: "push", mult: 100, label: "push" };
  return { status: "lost", mult: 0, label: "lost" };
}

export async function startBlackjack(userId: string, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<CardResult<BjView>> {
  const st: BjState = { player: [draw(), draw()], dealer: [draw()], doubled: false };
  const s = await start(userId, "blackjack", stake, st, limits, audit);
  if (!s.ok) return s;
  // A natural blackjack settles at once (the dealer takes the hole card to check for a push).
  if (isBlackjack(st.player)) {
    await withLock(`cards:${s.id}`, async () => {
      const g = (await get<Row0>("card_games", s.id))!;
      const dealer = [...st.dealer, draw()];
      const o = outcome(st.player, dealer);
      await commit(finishOps(g, o.status, o.mult, { ...st, dealer }, limits, o.label));
    });
    return { ok: true, game: bjView((await get<Row0>("card_games", s.id))!), balance: await betBalance(userId, "real") };
  }
  return { ok: true, game: bjView((await get<Row0>("card_games", s.id))!), balance: s.balance };
}

export async function blackjackMove(userId: string, move: "hit" | "stand" | "double", limits: BetLimits = DEFAULT_LIMITS): Promise<CardResult<BjView>> {
  const open = await openGame(userId, "blackjack");
  if (!open) return { ok: false, error: "Deal a hand first." };
  const run = async (): Promise<CardResult<BjView>> => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This hand is over." };
    const st = JSON.parse(g.state) as BjState;
    const finish = async (s: BjState, extra: Op[] = [], stake = g.stake) => {
      const dealer = handValue(s.player).total > 21 ? [...s.dealer, draw()] : dealerPlays([...s.dealer, draw()]);
      const o = outcome(s.player, dealer);
      await commit([...extra, ...finishOps({ ...g, stake }, o.status, o.mult, { ...s, dealer }, limits, o.label)]);
    };
    if (move === "hit") {
      const player = [...st.player, draw()];
      const t = handValue(player).total;
      if (t >= 21) await finish({ ...st, player });
      else await commit([op.update("card_games", g.$id, { state: JSON.stringify({ ...st, player }) })]);
    } else if (move === "stand") {
      await finish(st);
    } else {
      if (st.player.length !== 2 || st.doubled) return { ok: false, error: "You can double only on your first two cards." };
      const balance = await betBalance(userId, "real");
      if (balance < g.stake) return { ok: false, error: `Doubling needs another ${naira(g.stake)}; your wallet has ${naira(balance)}.` };
      const at = nowIso();
      const extra: Op[] = [
        op.create("ledger_entries", `cd${g.$id}`, { user_id: userId, wallet: "funding", amount: -g.stake, kind: "game_stake", status: "completed", ref: `${g.ref}-D`, description: "Blackjack double", provider: "games", created_at: at }),
      ];
      await finish({ ...st, player: [...st.player, draw()], doubled: true }, extra, g.stake * 2);
    }
    return { ok: true, game: bjView((await get<Row0>("card_games", g.$id))!), balance: await betBalance(userId, "real") };
  };
  // Doubling takes more money, so it also holds the wallet lock.
  return withLock(`cards:${open.$id}`, () => (move === "double" ? withLock(`funding:${userId}`, run) : run()));
}

// ---------- Penalty shootout ----------
// Five kicks. Pick a corner (0 left, 1 middle, 2 right); the keeper dives to a random one. Score and the multiplier grows by
// 1.5x (97% of fair); a save loses the stake. Cash out after any goal; five goals cash out by themselves.

type PenaltyState = { kicks: { aim: number; dive: number }[] };
export type PenaltyView = { id: string; ref: string; stake: number; status: string; kicks: PenaltyState["kicks"]; goals: number; mult: number; next: number; payout: number | null };

function penaltyView(g: Row<Row0>): PenaltyView {
  const st = JSON.parse(g.state) as PenaltyState;
  const goals = st.kicks.filter((k) => k.aim !== k.dive).length;
  return {
    id: g.$id, ref: g.ref, stake: g.stake, status: g.status, kicks: st.kicks, goals,
    mult: g.status === "open" ? (goals ? penaltyMultiplier(goals) : 0) : (g.mult ?? 0), next: penaltyMultiplier(goals + 1), payout: g.payout,
  };
}

export async function startPenalty(userId: string, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<CardResult<PenaltyView>> {
  const s = await start(userId, "penalty", stake, { kicks: [] } satisfies PenaltyState, limits, audit);
  if (!s.ok) return s;
  return { ok: true, game: penaltyView((await get<Row0>("card_games", s.id))!), balance: s.balance };
}

/** Shoot at corner 0–2, or cash out. */
export async function penaltyMove(userId: string, move: 0 | 1 | 2 | "cash", limits: BetLimits = DEFAULT_LIMITS): Promise<CardResult<PenaltyView>> {
  const open = await openGame(userId, "penalty");
  if (!open) return { ok: false, error: "Start a shootout first." };
  return withLock(`cards:${open.$id}`, async (): Promise<CardResult<PenaltyView>> => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This shootout is over." };
    const st = JSON.parse(g.state) as PenaltyState;
    const goals = st.kicks.length;
    if (move === "cash") {
      if (!goals) return { ok: false, error: "Score at least one goal first." };
      const m = penaltyMultiplier(goals);
      await commit(finishOps(g, "won", m, st, limits, `cash-out at ${formatMult(m)}`));
    } else {
      if (![0, 1, 2].includes(move)) return { ok: false, error: "Pick a corner." };
      const kick = { aim: move, dive: randomInt(0, 3) };
      const nst: PenaltyState = { kicks: [...st.kicks, kick] };
      if (kick.aim === kick.dive) await commit(finishOps(g, "lost", 0, nst, limits, "saved"));
      else if (goals + 1 >= PENALTY_KICKS) {
        const m = penaltyMultiplier(PENALTY_KICKS);
        await commit(finishOps(g, "won", m, nst, limits, `five goals: ${formatMult(m)}`));
      } else await commit([op.update("card_games", g.$id, { state: JSON.stringify(nst) })]);
    }
    return { ok: true, game: penaltyView((await get<Row0>("card_games", g.$id))!), balance: await betBalance(userId, "real") };
  });
}

// ---------- Video Poker (Jacks or Better) ----------
// Deal five cards from a fresh 52-card deck; the member holds any of them and draws once. Replacement cards come from the 47 not
// yet seen, drawn only at the draw (nothing hidden is stored). Paid by POKER_PAYS on the final hand.

type PokerState = { hand: Card[]; held: boolean[] | null; result: string | null };
export type PokerView = { id: string; ref: string; stake: number; status: string; hand: Card[]; held: boolean[] | null; result: string | null; payout: number | null; mult: number };

function pokerView(g: Row<Row0>): PokerView {
  const st = JSON.parse(g.state) as PokerState;
  return { id: g.$id, ref: g.ref, stake: g.stake, status: g.status, hand: st.hand, held: st.held, result: st.result, payout: g.payout, mult: g.mult ?? 0 };
}

/** n distinct cards not in `seen`. */
function fromDeck(n: number, seen: Card[]): Card[] {
  const deck: Card[] = [];
  for (let r = 1; r <= 13; r++) for (let s = 0; s < 4; s++) if (!seen.some((c) => c.r === r && c.s === s)) deck.push({ r, s });
  const out: Card[] = [];
  for (let i = 0; i < n; i++) out.push(deck.splice(randomInt(0, deck.length), 1)[0]!);
  return out;
}

export async function startPoker(userId: string, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<CardResult<PokerView>> {
  const s = await start(userId, "poker", stake, { hand: fromDeck(5, []), held: null, result: null } satisfies PokerState, limits, audit);
  if (!s.ok) return s;
  return { ok: true, game: pokerView((await get<Row0>("card_games", s.id))!), balance: s.balance };
}

/** Draw: replace every card not held, then pay the final hand. */
export async function pokerDraw(userId: string, held: boolean[], limits: BetLimits = DEFAULT_LIMITS): Promise<CardResult<PokerView>> {
  if (!Array.isArray(held) || held.length !== 5) return { ok: false, error: "Choose which cards to hold." };
  const open = await openGame(userId, "poker");
  if (!open) return { ok: false, error: "Deal a hand first." };
  return withLock(`cards:${open.$id}`, async (): Promise<CardResult<PokerView>> => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This hand is over." };
    const st = JSON.parse(g.state) as PokerState;
    const fresh = fromDeck(held.filter((h) => !h).length, st.hand);
    let k = 0;
    const hand = st.hand.map((c, i) => (held[i] ? c : fresh[k++]!));
    const m = pokerMultiplier(hand);
    const result = pokerHand(hand);
    await commit(finishOps(g, m ? "won" : "lost", m, { hand, held: held.map(Boolean), result }, limits, result ?? "no win"));
    return { ok: true, game: pokerView((await get<Row0>("card_games", g.$id))!), balance: await betBalance(userId, "real") };
  });
}

// ---------- Naija Whot! ----------
// The member against the computer, Nigerian rules (see lib/whot.ts). The market and the computer's hand stay on the server;
// the view shows only how many cards they hold. A win pays WHOT_PAYOUT, an equal count when the market runs out returns the stake.

export type WhotView = {
  id: string; ref: string; stake: number; status: string; hand: WCard[]; cpuCount: number; cpuHand: WCard[] | null; market: number;
  top: WCard; need: Shape | null; log: string[]; playable: boolean[]; payout: number | null;
};

function whotView(g: Row<Row0>): WhotView {
  const st = JSON.parse(g.state) as WState;
  return {
    id: g.$id, ref: g.ref, stake: g.stake, status: g.status, hand: st.hand, cpuCount: st.cpu.length,
    cpuHand: g.status === "open" ? null : st.cpu, market: st.market.length, top: st.top, need: st.need, log: st.log.slice(-8),
    playable: g.status === "open" ? playable(st) : st.hand.map(() => false), payout: g.payout,
  };
}

function shuffled(): WCard[] {
  const d = newDeck();
  for (let i = d.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [d[i], d[j]] = [d[j]!, d[i]!];
  }
  return d;
}

/** Ops that close a Whot game on its outcome. */
function whotFinish(g: Row<Row0>, out: Exclude<WOutcome, null>, st: WState, limits: BetLimits): Op[] {
  if (out === "win") return finishOps(g, "won", WHOT_PAYOUT, st, limits, `win · ${WHOT_PAYOUT / 100}x`);
  if (out === "push") return finishOps(g, "push", 100, st, limits, "equal count · stake back");
  return finishOps(g, "lost", 0, st, limits, "lost");
}

export async function startWhot(userId: string, stake: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<CardResult<WhotView>> {
  const s = await start(userId, "whot", stake, deal(shuffled()), limits, audit);
  if (!s.ok) return s;
  return { ok: true, game: whotView((await get<Row0>("card_games", s.id))!), balance: s.balance };
}

/** Play card `index` (naming a shape for a Whot 20), or go to market (index null). The computer answers at once. */
export async function whotMove(userId: string, index: number | null, shape: Shape | null, limits: BetLimits = DEFAULT_LIMITS): Promise<CardResult<WhotView>> {
  const open = await openGame(userId, "whot");
  if (!open) return { ok: false, error: "Start a game first." };
  return withLock(`cards:${open.$id}`, async (): Promise<CardResult<WhotView>> => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This game is over." };
    const st = JSON.parse(g.state) as WState;
    if (index === null && playable(st).some(Boolean)) return { ok: false, error: "You have a card you can play. Go to market only when you can't." };
    let out: WOutcome;
    try {
      out = playerMove(st, index, shape);
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : "That move isn't allowed." };
    }
    if (out) await commit(whotFinish(g, out, st, limits));
    else await commit([op.update("card_games", g.$id, { state: JSON.stringify(st) })]);
    return { ok: true, game: whotView((await get<Row0>("card_games", g.$id))!), balance: await betBalance(userId, "real") };
  });
}

/** For a game left open (Auto-repair): if any move was made, settle it by counting the hands, as when the market runs out. */
export async function whotCount(userId: string, limits: BetLimits = DEFAULT_LIMITS): Promise<void> {
  const open = await openGame(userId, "whot");
  if (!open) return;
  await withLock(`cards:${open.$id}`, async () => {
    const g = (await get<Row0>("card_games", open.$id))!;
    if (g.status !== "open") return;
    const st = JSON.parse(g.state) as WState;
    if (st.log.length <= 1) return; // nothing played: the stake is refunded instead
    const you = handTotal(st.hand), cpu = handTotal(st.cpu);
    st.log.push(`Game left unfinished. Count: you ${you}, computer ${cpu}.`);
    await commit(whotFinish(g, you < cpu ? "win" : you > cpu ? "lose" : "push", st, limits));
  });
}
