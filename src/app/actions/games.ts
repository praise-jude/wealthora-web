"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { cashOutMines, playInstant, revealMine, startMines, type GameResult, type MinesResult } from "@/server/games";
import { betLimits, getSettings } from "@/server/settings";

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

export async function playGameAction(game: string, stakeText: string, params: { target?: number; over?: boolean }): Promise<GameResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  if (game !== "dice" && game !== "plinko" && game !== "wheel") return { ok: false, error: "Unknown game." };
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  const r = await playInstant(user.id, game, stake, { target: Number(params?.target), over: params?.over === true }, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  revalidatePath("/dashboard/games");
  return r;
}

export async function minesStartAction(stakeText: string, mines: number): Promise<MinesResult> {
  const user = await requireUser();
  const cfg = await open();
  if (!cfg) return OFF;
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const ip = await clientIp();
  return startMines(user.id, stake, Number(mines), betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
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
