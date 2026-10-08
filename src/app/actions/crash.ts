"use server";

import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { betBalance } from "@/server/betting";
import { cashOutCrash, crashState, danfo, jet, placeCrashBet, type CrashState } from "@/server/crash";
import { betLimits, getSettings } from "@/server/settings";
import { gameBlock } from "@/server/gamecontrols";

export type CrashActionState = { error?: string; success?: string } | undefined;

/** Rocket runs on real money only, while Real-money betting and Real-money virtual games are both on. */
async function open() {
  const cfg = await getSettings();
  return cfg.realBetting && cfg.virtualReal ? cfg : null;
}

/** Rocket (default) or Jet: each crash game has its own rounds. */
type Game = "rocket" | "jet" | "danfo";
const engine = (game: Game) => (game === "jet" ? jet : game === "danfo" ? danfo : { crashState, placeCrashBet, cashOutCrash });
const NAME: Record<Game, string> = { rocket: "Rocket", jet: "Jet", danfo: "Danfo Rush" };

/** Polled about once a second by the game screen. */
export async function crashPoll(game: Game = "rocket"): Promise<(CrashState & { balance: number }) | null> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return null;
  const [state, balance] = await Promise.all([engine(game).crashState(user.id, betLimits(cfg)), betBalance(user.id, "real")]);
  return { ...state, balance };
}

export async function crashBetAction(stakeText: string, autoText: string, game: Game = "rocket"): Promise<CrashActionState> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: `${NAME[game] ?? "This game"} isn't available right now.` };
  const naira = Number(String(stakeText ?? "").replace(/[,\s₦]/g, ""));
  if (!Number.isFinite(naira) || naira <= 0) return { error: "Enter your stake." };
  const autoRaw = String(autoText ?? "").replace(/[\sx×]/gi, "");
  const auto = autoRaw === "" ? null : Math.round(Number(autoRaw) * 100);
  if (auto !== null && !Number.isFinite(auto)) return { error: "Auto cash-out must be a number, like 2.00." };
  const closed = await gameBlock(game, Math.round(naira * 100));
  if (closed) return { error: closed };
  const ip = await clientIp();
  const r = await engine(game).placeCrashBet(user.id, Math.round(naira * 100), auto, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  return r.ok ? { success: r.message } : { error: r.error };
}

export async function crashCashOutAction(game: Game = "rocket"): Promise<CrashActionState> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return { error: `${NAME[game] ?? "This game"} isn't available right now.` };
  const r = await engine(game).cashOutCrash(user.id, betLimits(cfg));
  return r.ok ? { success: r.message } : { error: r.error };
}
