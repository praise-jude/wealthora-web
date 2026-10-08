"use server";

import { revalidatePath } from "next/cache";
import { RACE_KINDS, type RaceKind } from "@/lib/vracing";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { jackpotAfterPlay } from "@/server/extras";
import { betLimits, getSettings } from "@/server/settings";
import { placeRaceBet } from "@/server/vracing";
import { gameBlock } from "@/server/gamecontrols";

export async function raceBetAction(kind: string, race: number, runner: number, market: string, odds: number, stakeText: string): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting || !cfg.virtualReal) return { error: "Virtual racing isn't available right now." };
  if (!RACE_KINDS.includes(kind as RaceKind) || (market !== "win" && market !== "place")) return { error: "That bet isn't offered." };
  const n = Number(String(stakeText ?? "").replace(/[,\s₦]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return { error: "Enter your stake." };
  const stake = Math.round(n * 100);
  const closed = await gameBlock(kind, stake);
  if (closed) return { error: closed };
  const ip = await clientIp();
  const r = await placeRaceBet(user.id, kind as RaceKind, Number(race), Number(runner), market, Number(odds), stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  await jackpotAfterPlay(user.id, stake, r.ref, cfg.jackpotSeed * 100).catch(() => 0);
  revalidatePath(`/dashboard/racing/${kind}`);
  return { success: `Bet ${r.ref} placed. Good luck!` };
}
