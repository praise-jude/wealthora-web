"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { blackjackMove, hiloMove, penaltyMove, pokerDraw, startBlackjack, startHilo, startPenalty, startPoker, startWhot, whotMove, type BjView, type CardResult, type HiloView, type PenaltyView, type PokerView, type WhotView } from "@/server/cards";
import { SHAPES, type Shape } from "@/lib/whot";
import { claimLoginReward, jackpotAfterPlay, takeFreeSpin, type LoginClaim, type SpinResult } from "@/server/extras";
import { placeBasketBet } from "@/server/vbasket";
import { placeTennisBet } from "@/server/vtennis";
import { placeBoxingBet } from "@/server/vboxing";
import { placeAyoBet } from "@/server/vayo";
import { playInstant as playInstantVirtual, type InstantResult } from "@/server/instant";
import { lwHistory, lwResult, myLw, placeLw, settleLw, type LwResult, type LwTicket } from "@/server/livewheel";
import { lwSpinFor } from "@/lib/livewheel";
import { drawEngines, type K80Result, type K80Ticket } from "@/server/keno80";
import { drawFor, isDrawKey, type DrawKey } from "@/lib/keno80";
import { lottoBalls, myLotto, placeLotto, settleLotto, type LottoResult, type LottoTicket } from "@/server/lotto";
import { lottoDrawFor } from "@/lib/games";
import { cashOutMines, INSTANT, playInstant, revealMine, startMines, type GameResult, type InstantGame, type MinesResult } from "@/server/games";
import { betLimits, getSettings } from "@/server/settings";
import { gameBlock } from "@/server/gamecontrols";

/** The games run on real money only, while Real-money betting and Real-money virtual games are both on. */
async function open() {
  const cfg = await getSettings();
  return cfg.realBetting && cfg.virtualReal ? cfg : null;
}
const OFF = { ok: false as const, error: "Games aren't available right now." };
const kobo = (text: string) => {
  const n = Number(String(text ?? "").replace(/[,\s₦]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
/** Every result can carry a jackpot win (0 almost always) and the wallet balance after it. */
type WithJackpot<T> = T & { jackpot?: number };
async function jackpot<T extends { ok: boolean }>(r: T, userId: string, stake: number, gameRef: string | undefined, seedNaira: number): Promise<WithJackpot<T>> {
  if (!r.ok || !gameRef) return r;
  const won = await jackpotAfterPlay(userId, stake, gameRef, seedNaira * 100);
  if (!won) return r;
  return { ...r, jackpot: won, balance: await betBalance(userId, "real") };
}

type Params = { target?: number; over?: boolean; picks?: number[]; card?: number; horse?: number; side?: string; bet?: string; risk?: string };

export async function playGameAction(game: string, stakeText: string, params: Params): Promise<WithJackpot<GameResult>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (!INSTANT.includes(game as InstantGame)) return { ok: false, error: "Unknown game." };
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const closed = await gameBlock(game, stake);
  if (closed) return { ok: false, error: closed };
  const ip = await clientIp();
  // Only plain values go through; each game checks its own settings.
  const clean = {
    target: Number(params?.target),
    over: params?.over === true,
    picks: Array.isArray(params?.picks) ? params.picks.slice(0, 10).map(Number) : [],
    card: Number(params?.card),
    horse: Number(params?.horse),
    side: String(params?.side ?? ""),
    bet: String(params?.bet ?? "").slice(0, 10),
    risk: String(params?.risk ?? "low").slice(0, 10),
  };
  const r = await playInstant(user.id, game as InstantGame, stake, clean, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  revalidatePath("/dashboard/games");
  return jackpot(r, user.id, stake, r.ok ? r.ref : undefined, cfg.jackpotSeed);
}

export async function minesStartAction(stakeText: string, mines: number): Promise<WithJackpot<MinesResult>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  const closed = await gameBlock("mines", stake);
  if (closed) return { ok: false, error: closed };
  const r = await startMines(user.id, stake, Number(mines), betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  return jackpot(r, user.id, stake, r.ok ? r.game.ref : undefined, cfg.jackpotSeed);
}

export async function minesRevealAction(tile: number): Promise<MinesResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  return revealMine(user.id, Number(tile), betLimits(cfg));
}

export async function minesCashOutAction(): Promise<MinesResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const r = await cashOutMines(user.id, betLimits(cfg));
  revalidatePath("/dashboard/games");
  return r;
}

// ---------- Hi-Lo and Blackjack ----------

export async function cardStartAction(game: "hilo" | "blackjack" | "penalty" | "poker" | "whot", stakeText: string): Promise<WithJackpot<CardResult<HiloView | BjView | PenaltyView | PokerView | WhotView>>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  const closed = await gameBlock(game, stake);
  if (closed) return { ok: false, error: closed };
  const audit = (action: string, target?: string) => auditOp({ actor: user, action, target, ip });
  const r =
    game === "hilo" ? await startHilo(user.id, stake, betLimits(cfg), audit)
    : game === "penalty" ? await startPenalty(user.id, stake, betLimits(cfg), audit)
    : game === "poker" ? await startPoker(user.id, stake, betLimits(cfg), audit)
    : game === "whot" ? await startWhot(user.id, stake, betLimits(cfg), audit)
    : await startBlackjack(user.id, stake, betLimits(cfg), audit);
  return jackpot(r, user.id, stake, r.ok ? r.game.ref : undefined, cfg.jackpotSeed);
}

export async function hiloAction(move: "hi" | "lo" | "skip" | "cash"): Promise<CardResult<HiloView>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (!["hi", "lo", "skip", "cash"].includes(move)) return { ok: false, error: "Unknown move." };
  return hiloMove(user.id, move, betLimits(cfg));
}

export async function blackjackAction(move: "hit" | "stand" | "double"): Promise<CardResult<BjView>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (!["hit", "stand", "double"].includes(move)) return { ok: false, error: "Unknown move." };
  return blackjackMove(user.id, move, betLimits(cfg));
}

export async function penaltyAction(move: 0 | 1 | 2 | "cash"): Promise<CardResult<PenaltyView>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (move !== "cash" && ![0, 1, 2].includes(Number(move))) return { ok: false, error: "Pick a corner." };
  return penaltyMove(user.id, move === "cash" ? "cash" : (Number(move) as 0 | 1 | 2), betLimits(cfg));
}

export async function pokerDrawAction(held: boolean[]): Promise<CardResult<PokerView>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (!Array.isArray(held) || held.length !== 5) return { ok: false, error: "Choose which cards to hold." };
  return pokerDraw(user.id, held.map((h) => h === true), betLimits(cfg));
}

/** Naija Whot!: play card `index` (a shape for a Whot 20), or go to market with null. */
export async function whotAction(index: number | null, shape: string | null): Promise<CardResult<WhotView>> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (index !== null && (!Number.isInteger(index) || index < 0 || index > 200)) return { ok: false, error: "Pick a card from your hand." };
  const s = SHAPES.includes(shape as never) ? (shape as Shape) : null;
  return whotMove(user.id, index, s, betLimits(cfg));
}

// ---------- Daily free spin ----------

export async function freeSpinAction(): Promise<SpinResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { ok: false, error: "The daily free spin isn't available right now." };
  const r = await takeFreeSpin(user.id, cfg.dailySpinBase * 100);
  revalidatePath("/dashboard/games");
  return r;
}

// ---------- Lucky 6 ----------

export async function lottoPlaceAction(picks: number[], stakeText: string): Promise<LottoResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  const closed = await gameBlock("lucky6", stake);
  if (closed) return { ok: false, error: closed };
  const r = await placeLotto(user.id, Array.isArray(picks) ? picks.slice(0, 6) : [], stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (r.ok) await jackpot(r, user.id, stake, r.ref, cfg.jackpotSeed);
  return r;
}

/** Polled by the Lucky 6 screen: settles finished draws and returns the member's tickets and wallet. */
export async function lottoPollAction(): Promise<{ tickets: LottoTicket[]; balance: number; last: { draw: number; balls: number[] } | null } | null> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return null;
  const now = Date.now();
  await settleLotto(now, betLimits(cfg));
  const lastDraw = lottoDrawFor(now) - 1;
  const [tickets, balance, balls] = await Promise.all([myLotto(user.id), betBalance(user.id, "real"), lottoBalls(lastDraw, now)]);
  return { tickets, balance, last: balls ? { draw: lastDraw, balls } : null };
}

// ---------- Virtual Basketball ----------

export async function basketBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: "Virtual Basketball isn't available right now." };
  const stake = kobo(stakeText);
  if (!stake) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 6) return { error: "Your slip couldn't be read. Refresh and try again." };
  const ip = await clientIp();
  const closed = await gameBlock("basketball", stake);
  if (closed) return { error: closed };
  const r = await placeBasketBet(user.id, round, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  await jackpot({ ok: true }, user.id, stake, r.ref, cfg.jackpotSeed);
  revalidatePath("/dashboard/basketball");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}

// ---------- Keno 80 and Lotto 5/90 ----------

export async function k80PlaceAction(picks: number[], stakeText: string, game: DrawKey = "keno80"): Promise<K80Result> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  if (!isDrawKey(game)) return OFF;
  const closed = await gameBlock(game, stake);
  if (closed) return { ok: false, error: closed };
  const r = await drawEngines[game].place(user.id, Array.isArray(picks) ? picks.slice(0, 10) : [], stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (r.ok) await jackpot(r, user.id, stake, r.ref, cfg.jackpotSeed);
  return r;
}

/** Polled by the Keno 80 and Lotto 5/90 screens. */
export async function k80PollAction(game: DrawKey = "keno80"): Promise<{ tickets: K80Ticket[]; balance: number; last: { draw: number; balls: number[] } | null } | null> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg || !isDrawKey(game)) return null;
  const E = drawEngines[game];
  const now = Date.now();
  await E.settle(now, betLimits(cfg));
  const lastDraw = drawFor(E.game, now) - 1;
  const [tickets, balance, balls] = await Promise.all([E.mine(user.id), betBalance(user.id, "real"), E.balls(lastDraw, now)]);
  return { tickets, balance, last: balls ? { draw: lastDraw, balls } : null };
}

// ---------- Daily login reward ----------

export async function claimLoginAction(): Promise<LoginClaim> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { ok: false, error: "Daily rewards aren't available right now." };
  const r = await claimLoginReward(user.id, cfg.loginRewardBase * 100);
  revalidatePath("/dashboard");
  return r;
}

// ---------- Live Wheel ----------

export async function lwPlaceAction(value: number, stakeText: string): Promise<LwResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  const closed = await gameBlock("livewheel", stake);
  if (closed) return { ok: false, error: closed };
  const r = await placeLw(user.id, Number(value), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (r.ok) await jackpot(r, user.id, stake, r.ref, cfg.jackpotSeed);
  return r;
}

/** Polled by the Live Wheel screen. */
export async function lwPollAction(): Promise<{ tickets: LwTicket[]; balance: number; history: number[]; last: { spin: number; segment: number } | null } | null> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return null;
  const now = Date.now();
  await settleLw(now);
  const lastSpin = lwSpinFor(now) - 1;
  const [tickets, balance, history, seg] = await Promise.all([myLw(user.id), betBalance(user.id, "real"), lwHistory(15, now), lwResult(lastSpin, now)]);
  return { tickets, balance, history, last: seg === null ? null : { spin: lastSpin, segment: seg } };
}

// ---------- Virtual Tennis ----------

export async function tennisBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: "Virtual Tennis isn't available right now." };
  const stake = kobo(stakeText);
  if (!stake) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 4) return { error: "Your slip couldn't be read. Refresh and try again." };
  const ip = await clientIp();
  const closed = await gameBlock("tennis", stake);
  if (closed) return { error: closed };
  const r = await placeTennisBet(user.id, round, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  await jackpot({ ok: true }, user.id, stake, r.ref, cfg.jackpotSeed);
  revalidatePath("/dashboard/tennis");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}

// ---------- Virtual Boxing ----------

export async function boxingBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: "Virtual Boxing isn't available right now." };
  const stake = kobo(stakeText);
  if (!stake) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 4) return { error: "Your slip couldn't be read. Refresh and try again." };
  const ip = await clientIp();
  const closed = await gameBlock("boxing", stake);
  if (closed) return { error: closed };
  const r = await placeBoxingBet(user.id, round, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  await jackpot({ ok: true }, user.id, stake, r.ref, cfg.jackpotSeed);
  revalidatePath("/dashboard/boxing");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}

// ---------- Instant Virtual Football ----------

export async function instantPlayAction(board: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<InstantResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { ok: false, error: "Instant Virtuals aren't available right now." };
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  if (!Number.isInteger(board) || !Array.isArray(picks) || picks.length > 8) return { ok: false, error: "Your slip couldn't be read. Refresh and try again." };
  const ip = await clientIp();
  const closed = await gameBlock("instant", stake);
  if (closed) return { ok: false, error: closed };
  const r = await playInstantVirtual(user.id, board, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (r.ok) await jackpot({ ok: true }, user.id, stake, r.ref, cfg.jackpotSeed);
  return r;
}

// ---------- Ayo Showdown ----------

export async function ayoBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: "Ayo Showdown isn't available right now." };
  const stake = kobo(stakeText);
  if (!stake) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 4) return { error: "Your slip couldn't be read. Refresh and try again." };
  const ip = await clientIp();
  const closed = await gameBlock("ayo", stake);
  if (closed) return { error: closed };
  const r = await placeAyoBet(user.id, round, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  await jackpot({ ok: true }, user.id, stake, r.ref, cfg.jackpotSeed);
  revalidatePath("/dashboard/ayo");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}
