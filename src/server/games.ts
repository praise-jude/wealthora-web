/**
 * Instant games: Dice, Plinko and Wheel (settled the moment they are played) and Mines (pick tiles one at a time, cash out any time).
 * Real money only, from the Funding wallet, and only while Real-money betting and Real-money virtual games are both on.
 *
 * All randomness comes from node:crypto on the server; Mines keeps its mine positions in the database and never sends them to the
 * browser until the game is over. Stake and winnings are written in one transaction with the game row, winnings with fixed row ids,
 * so nothing is paid twice.
 *
 * Plain TypeScript with explicit .ts imports so it also runs from Node scripts and tests.
 */
import { randomBytes, randomInt } from "node:crypto";
import { first, get, isConflict, list, newId, nowIso, op, Q, transact, withLock, type Op, type Row } from "./appwrite.ts";
import { betBalance, type AuditFn } from "./betting.ts";
import { rgBetBlock } from "./rg.ts";
import { DEFAULT_LIMITS, type BetLimits } from "../lib/betting.ts";
import { rouletteLabel } from "../lib/games.ts";
import {
  COIN_MULT, dragonMultiplier, baccaratCoup, baccaratMultiplier, SCRATCH_PRIZES, rouletteMultiplier, rouletteValid, diceMultiplier, diceWins, formatMult, KENO_DRAWN, KENO_NUMBERS, KENO_PAYS, MINES_TILES, minesMultiplier, PLINKO_ROWS, PLINKO_RISK, raceCard, raceCardAt,
  SLOT_WEIGHTS, slotMultiplier, WHEEL, type Game,
} from "../lib/games.ts";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const NAMES: Record<Game, string> = {
  dice: "Dice", plinko: "Plinko", wheel: "Wheel", mines: "Mines", keno: "Keno", slots: "Slots", race: "Horse Racing", coin: "Heads or Tails", roulette: "Roulette", hilo: "Hi-Lo", blackjack: "Blackjack",
  baccarat: "Baccarat", scratch: "Scratch Card", penalty: "Penalty Shootout", poker: "Video Poker", dragon: "Dragon Tiger",
};
export type InstantGame = "dice" | "plinko" | "wheel" | "keno" | "slots" | "race" | "coin" | "roulette" | "baccarat" | "scratch" | "dragon";
export const INSTANT: InstantGame[] = ["dice", "plinko", "wheel", "keno", "slots", "race", "coin", "roulette", "baccarat", "scratch", "dragon"];
/** Crypto shuffle of 0..n-1. */
function shuffled(n: number): number[] {
  const all = Array.from({ length: n }, (_, i) => i);
  for (let i = all.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  return all;
}
/** Index drawn with the given weights. */
function weighted(weights: number[]): number {
  let x = randomInt(0, weights.reduce((a, b) => a + b, 0));
  for (let i = 0; i < weights.length; i++) if ((x -= weights[i]!) < 0) return i;
  return weights.length - 1;
}
export const ref = (g: Game) => `${g.slice(0, 3).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;

export type GameResult = { ok: false; error: string } | { ok: true; ref: string; mult: number; payout: number; balance: number; result: Record<string, unknown> };

/** Checks shared by every game before money moves: stake range, limits and self-exclusion. */
export async function precheck(userId: string, stake: number, limits: BetLimits): Promise<string | null> {
  if (!Number.isInteger(stake) || stake < limits.minStake || stake > limits.maxStake) return `Stake ${naira(limits.minStake)} to ${naira(limits.maxStake)}.`;
  return rgBetBlock(userId, "real", stake, false);
}

/** Draw an instant game's result. Returns null for bad parameters. */
function draw(game: InstantGame, params: Record<string, unknown>, now = Date.now()): { mult: number; result: Record<string, unknown>; params: Record<string, unknown> } | null {
  if (game === "dice") {
    const target = Number(params.target), over = params.over === true;
    if (!Number.isInteger(target) || target < 2 || target > 98) return null;
    const roll = randomInt(0, 10_000);
    return { mult: diceWins(roll, target, over) ? diceMultiplier(target, over) : 0, result: { roll }, params: { target, over } };
  }
  if (game === "plinko") {
    const path = Array.from({ length: PLINKO_ROWS }, () => randomInt(0, 2));
    const slot = path.reduce((a, b) => a + b, 0);
    const risk = params.risk === "medium" || params.risk === "high" ? params.risk : "low";
    return { mult: PLINKO_RISK[risk][slot]!, result: { path, slot }, params: { risk } };
  }
  if (game === "keno") {
    const raw = Array.isArray(params.picks) ? params.picks : [];
    const picks = [...new Set(raw.map(Number))].sort((a, b) => a - b);
    if (picks.length < 1 || picks.length > 10 || picks.length !== raw.length || picks.some((n) => !Number.isInteger(n) || n < 1 || n > KENO_NUMBERS)) return null;
    const drawn = shuffled(KENO_NUMBERS).slice(0, KENO_DRAWN).map((i) => i + 1).sort((a, b) => a - b);
    const hits = picks.filter((n) => drawn.includes(n)).length;
    return { mult: KENO_PAYS[picks.length]![hits] ?? 0, result: { drawn, hits }, params: { picks } };
  }
  if (game === "slots") {
    const reels = [weighted(SLOT_WEIGHTS), weighted(SLOT_WEIGHTS), weighted(SLOT_WEIGHTS)];
    return { mult: slotMultiplier(reels), result: { reels }, params: {} };
  }
  if (game === "race") {
    // The card the member saw: the current one, or the one before if it changed while they were choosing.
    const card = Number(params.card), horse = Number(params.horse);
    const cur = raceCardAt(now);
    if (!Number.isInteger(card) || (card !== cur && card !== cur - 1) || !Number.isInteger(horse) || horse < 0 || horse > 5) return null;
    const runners = raceCard(card);
    const winner = weighted(runners.map((r) => r.chance));
    // The rest of the finishing order is for show: shuffled, after the winner.
    const order = [winner, ...shuffled(6).filter((i) => i !== winner)];
    return { mult: winner === horse ? runners[horse]!.odds : 0, result: { winner, order }, params: { card, horse } };
  }
  if (game === "dragon") {
    const bet = params.bet === "dragon" || params.bet === "tiger" || params.bet === "tie" ? params.bet : null;
    if (!bet) return null;
    const dragon = { r: randomInt(1, 14), s: randomInt(0, 4) }, tiger = { r: randomInt(1, 14), s: randomInt(0, 4) };
    return { mult: dragonMultiplier(bet, dragon, tiger), result: { dragon, tiger }, params: { bet } };
  }
  if (game === "baccarat") {
    const bet = params.bet === "player" || params.bet === "banker" || params.bet === "tie" ? params.bet : null;
    if (!bet) return null;
    const { player, banker } = baccaratCoup(() => ({ r: randomInt(1, 14), s: randomInt(0, 4) }));
    return { mult: baccaratMultiplier(bet, player, banker), result: { player, banker }, params: { bet } };
  }
  if (game === "scratch") {
    // Draw the prize first, then lay out a card that shows it: three of the winning amount, every other amount at most twice.
    let x = randomInt(0, 100_000), prize = 0;
    for (const [m, w] of SCRATCH_PRIZES) if (prize === 0 && (x -= w) < 0) prize = m;
    const amounts = SCRATCH_PRIZES.map(([m]) => m);
    const cells: number[] = prize ? [prize, prize, prize] : [];
    const count = (m: number) => cells.filter((c) => c === m).length;
    while (cells.length < 9) {
      const m = amounts[randomInt(0, amounts.length)]!;
      if (m !== prize && count(m) < 2) cells.push(m);
    }
    for (let i = cells.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [cells[i], cells[j]] = [cells[j]!, cells[i]!];
    }
    return { mult: prize, result: { cells, prize }, params: {} };
  }
  if (game === "roulette") {
    const bet = String(params.bet ?? "");
    if (!rouletteValid(bet)) return null;
    const n = randomInt(0, 37);
    return { mult: rouletteMultiplier(bet, n), result: { n }, params: { bet } };
  }
  if (game === "coin") {
    const side = params.side === "tails" ? "tails" : params.side === "heads" ? "heads" : null;
    if (!side) return null;
    const landed = randomInt(0, 2) ? "heads" : "tails";
    return { mult: landed === side ? COIN_MULT : 0, result: { landed }, params: { side } };
  }
  const segment = randomInt(0, WHEEL.length);
  return { mult: WHEEL[segment]!, result: { segment }, params: {} };
}

/** Play one round of an instant game. */
export async function playInstant(userId: string, game: InstantGame, stake: number, params: Record<string, unknown>, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<GameResult> {
  const blocked = await precheck(userId, stake, limits);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<GameResult> => {
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
    const d = draw(game, params);
    if (!d) return { ok: false, error: "Those settings aren't valid." };
    const payout = d.mult > 0 ? Math.min(Math.floor((stake * d.mult) / 100), limits.maxPayout) : 0;
    const id = newId();
    const r = ref(game);
    const at = nowIso();
    const a = audit?.(`played ${NAMES[game]} ${r} · stake ${naira(stake)} · ${payout ? `won ${naira(payout)} (${formatMult(d.mult)})` : "lost"}`, r);
    const ops: Op[] = [
      op.create("game_bets", id, { user_id: userId, game, stake, params: JSON.stringify(d.params), result: JSON.stringify(d.result), mult: d.mult, payout, ref: r, created_at: at }),
      op.create("ledger_entries", `gs${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref: r, description: `${NAMES[game]} stake`, provider: "games", created_at: at }),
    ];
    if (payout > 0) {
      ops.push(op.create("ledger_entries", `gw${id}`, { user_id: userId, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${r}-W`, description: `${NAMES[game]} win at ${formatMult(d.mult)}`, provider: "games", created_at: at }));
    }
    if (a) ops.push(a);
    await transact(ops);
    return { ok: true, ref: r, mult: d.mult, payout, balance: balance - stake + payout, result: d.result };
  });
}

// ---------- Mines ----------

type MinesRow = { user_id: string; stake: number; mines: number; mines_at: string; revealed: string; status: string; mult: number | null; payout: number | null; ref: string; created_at: string; settled_at: string | null };
export type MinesView = { id: string; ref: string; stake: number; mines: number; revealed: number[]; status: string; mult: number; next: number; payout: number | null; minesAt: number[] | null };

const tiles = (s: string): number[] => JSON.parse(s) as number[];
function minesView(g: Row<MinesRow>): MinesView {
  const revealed = tiles(g.revealed);
  const over = g.status !== "open";
  return {
    id: g.$id, ref: g.ref, stake: g.stake, mines: g.mines, revealed, status: g.status,
    mult: revealed.length ? minesMultiplier(g.mines, revealed.length) : 0,
    next: minesMultiplier(g.mines, revealed.length + 1),
    payout: g.payout,
    // Mine positions only once the game is over.
    minesAt: over ? tiles(g.mines_at) : null,
  };
}

/** The member's game in progress, if any. */
export async function openMines(userId: string): Promise<MinesView | null> {
  const g = await first<MinesRow>("mines_games", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  return g ? minesView(g) : null;
}

/** The member's most recent Mines game (open or finished), for the screen. */
export async function lastMines(userId: string): Promise<MinesView | null> {
  const { rows } = await list<MinesRow>("mines_games", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(1)]);
  return rows[0] ? minesView(rows[0]) : null;
}

export type MinesResult = { ok: false; error: string } | { ok: true; game: MinesView; balance: number };

export async function startMines(userId: string, stake: number, mines: number, limits: BetLimits = DEFAULT_LIMITS, audit?: AuditFn): Promise<MinesResult> {
  if (!Number.isInteger(mines) || mines < 1 || mines > 24) return { ok: false, error: "Choose 1 to 24 mines." };
  const blocked = await precheck(userId, stake, limits);
  if (blocked) return { ok: false, error: blocked };
  return withLock(`funding:${userId}`, async (): Promise<MinesResult> => {
    if (await openMines(userId)) return { ok: false, error: "Finish your game in progress first." };
    const balance = await betBalance(userId, "real");
    if (balance < stake) return { ok: false, error: `Your wallet has ${naira(balance)}, which is less than this stake. Add funds first.` };
    // Shuffle the 25 tiles with crypto randomness and take the first `mines` as mines.
    const all = Array.from({ length: MINES_TILES }, (_, i) => i);
    for (let i = all.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const id = newId();
    const r = ref("mines");
    const at = nowIso();
    const a = audit?.(`started Mines ${r} · stake ${naira(stake)} · ${mines} mine${mines === 1 ? "" : "s"}`, r);
    await transact([
      op.create("mines_games", id, { user_id: userId, stake, mines, mines_at: JSON.stringify(all.slice(0, mines).sort((x, y) => x - y)), revealed: "[]", status: "open", mult: null, payout: null, ref: r, created_at: at, settled_at: null }),
      op.create("ledger_entries", `ms${id}`, { user_id: userId, wallet: "funding", amount: -stake, kind: "game_stake", status: "completed", ref: r, description: "Mines stake", provider: "games", created_at: at }),
      ...(a ? [a] : []),
    ]);
    return { ok: true, game: minesView((await get<MinesRow>("mines_games", id))!), balance: balance - stake };
  });
}

/** Pay a Mines game at its current multiplier (capped at the maximum payout). Called under the game's lock. */
async function payMines(g: Row<MinesRow>, limits: BetLimits): Promise<Row<MinesRow>> {
  const revealed = tiles(g.revealed);
  const mult = minesMultiplier(g.mines, revealed.length);
  const payout = Math.min(Math.floor((g.stake * mult) / 100), limits.maxPayout);
  const at = nowIso();
  try {
    await transact([
      op.update("mines_games", g.$id, { status: "won", mult, payout, settled_at: at }),
      op.create("ledger_entries", `mw${g.$id}`, { user_id: g.user_id, wallet: "funding", amount: payout, kind: "game_win", status: "completed", ref: `${g.ref}-W`, description: `Mines cash-out at ${formatMult(mult)}`, provider: "games", created_at: at }),
    ]);
  } catch (e) {
    if (!isConflict(e)) throw e;
  }
  return (await get<MinesRow>("mines_games", g.$id))!;
}

/** Turn over one tile. A mine ends the game; clearing every safe tile cashes out by itself. */
export async function revealMine(userId: string, tile: number, limits: BetLimits = DEFAULT_LIMITS): Promise<MinesResult> {
  if (!Number.isInteger(tile) || tile < 0 || tile >= MINES_TILES) return { ok: false, error: "Choose a tile on the board." };
  const open = await first<MinesRow>("mines_games", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  if (!open) return { ok: false, error: "Start a game first." };
  return withLock(`mines:${open.$id}`, async (): Promise<MinesResult> => {
    let g = (await get<MinesRow>("mines_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This game is over." };
    const revealed = tiles(g.revealed);
    if (revealed.includes(tile)) return { ok: false, error: "You already turned that tile." };
    if (tiles(g.mines_at).includes(tile)) {
      await transact([op.update("mines_games", g.$id, { status: "lost", mult: 0, payout: 0, revealed: JSON.stringify([...revealed, tile]), settled_at: nowIso() })]);
    } else {
      await transact([op.update("mines_games", g.$id, { revealed: JSON.stringify([...revealed, tile]) })]);
      g = (await get<MinesRow>("mines_games", g.$id))!;
      if (tiles(g.revealed).length === MINES_TILES - g.mines) await payMines(g, limits);
    }
    g = (await get<MinesRow>("mines_games", g.$id))!;
    return { ok: true, game: minesView(g), balance: await betBalance(userId, "real") };
  });
}

/** Cash out the game in progress at the current multiplier. Needs at least one safe tile. */
export async function cashOutMines(userId: string, limits: BetLimits = DEFAULT_LIMITS): Promise<MinesResult> {
  const open = await first<MinesRow>("mines_games", [Q.equal("user_id", userId), Q.equal("status", "open")]);
  if (!open) return { ok: false, error: "You have no game in progress." };
  return withLock(`mines:${open.$id}`, async (): Promise<MinesResult> => {
    const g = (await get<MinesRow>("mines_games", open.$id))!;
    if (g.status !== "open") return { ok: false, error: "This game is over." };
    if (!tiles(g.revealed).length) return { ok: false, error: "Turn over at least one tile first." };
    const done = await payMines(g, limits);
    return { ok: true, game: minesView(done), balance: await betBalance(userId, "real") };
  });
}

export type GameHistoryRow = { ref: string; game: Game; stake: number; mult: number; payout: number; createdAt: string; detail: string };

/** A member's latest games of every kind, newest first. Mines games in progress are left out. */
export async function gameHistory(userId: string, limit = 15): Promise<GameHistoryRow[]> {
  const [bets, mines, cards] = await Promise.all([
    list<{ game: Game; stake: number; params: string; result: string; mult: number; payout: number; ref: string; created_at: string }>("game_bets", [Q.equal("user_id", userId), Q.desc("created_at"), Q.limit(limit)]),
    list<MinesRow>("mines_games", [Q.equal("user_id", userId), Q.notEqual("status", "open"), Q.desc("created_at"), Q.limit(limit)]),
    list<{ game: "hilo" | "blackjack"; stake: number; status: string; mult: number | null; payout: number | null; ref: string; created_at: string }>("card_games", [
      Q.equal("user_id", userId), Q.notEqual("status", "open"), Q.desc("created_at"), Q.limit(limit),
    ]),
  ]);
  const rows: GameHistoryRow[] = [
    ...bets.rows.map((b) => {
      const p = JSON.parse(b.params) as { target?: number; over?: boolean; picks?: number[]; card?: number; horse?: number; side?: string };
      const r = JSON.parse(b.result) as { roll?: number; slot?: number; hits?: number; reels?: number[]; winner?: number; landed?: string };
      const detail =
        b.game === "dice" ? `rolled ${((r.roll ?? 0) / 100).toFixed(2)}, ${p.over ? "over" : "under"} ${p.target}`
        : b.game === "plinko" ? `${(p as { risk?: string }).risk ?? "low"} risk, slot ${(r.slot ?? 0) + 1}`
        : b.game === "keno" ? `${r.hits ?? 0} of ${p.picks?.length ?? 0} numbers`
        : b.game === "slots" ? "spun the reels"
        : b.game === "race" ? `backed ${raceCard(p.card ?? 0)[p.horse ?? 0]?.name ?? "a horse"}, ${raceCard(p.card ?? 0)[r.winner ?? 0]?.name ?? "?"} won`
        : b.game === "coin" ? `called ${p.side}, landed ${r.landed}`
        : b.game === "baccarat" || b.game === "dragon" ? `bet on ${(p as { bet?: string }).bet}`
        : b.game === "scratch" ? ((r as { prize?: number }).prize ? "matched 3" : "no match")
        : b.game === "roulette" ? `${rouletteLabel(String((p as { bet?: string }).bet ?? ""))}, ball on ${(r as { n?: number }).n}`
        : "spun the wheel";
      return { ref: b.ref, game: b.game, stake: b.stake, mult: b.mult, payout: b.payout, createdAt: b.created_at, detail };
    }),
    ...cards.rows.map((g) => ({ ref: g.ref, game: g.game, stake: g.stake, mult: g.mult ?? 0, payout: g.payout ?? 0, createdAt: g.created_at, detail: g.status === "push" ? "push, stake back" : g.status })),
    ...mines.rows.map((g) => ({ ref: g.ref, game: "mines" as const, stake: g.stake, mult: g.mult ?? 0, payout: g.payout ?? 0, createdAt: g.created_at, detail: `${g.mines} mine${g.mines === 1 ? "" : "s"}, ${tiles(g.revealed).length - (g.status === "lost" ? 1 : 0)} safe` })),
  ];
  return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

