"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { betLimits, getSettings } from "@/server/settings";
import { placeVirtualBet } from "@/server/virtual";
import { placeCupBet } from "@/server/cup";
import { gameBlock } from "@/server/gamecontrols";

export type VirtualState = { error?: string; success?: string } | undefined;

/** Place a Virtual Football bet. Real money only when both real-money switches are on in Admin → Settings. */
export async function placeVirtualBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<VirtualState> {
  const user = await requireUser();
  const naira = Number(String(stakeText ?? "").replace(/[,\s₦]/g, ""));
  if (!Number.isFinite(naira) || naira <= 0) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 8) return { error: "Your slip couldn't be read. Refresh and try again." };
  const cfg = await getSettings();
  const mode = cfg.realBetting && cfg.virtualReal ? "real" : "demo";
  const closed = await gameBlock("virtual", Math.round(naira * 100));
  if (closed) return { error: closed };
  const ip = await clientIp();
  const r = await placeVirtualBet(
    user.id, round,
    picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })),
    Math.round(naira * 100), mode, betLimits(cfg),
    (action, target) => auditOp({ actor: user, action, target, ip }),
  );
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/virtual");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}

/** Place a Virtual Nations Cup bet (same slip as Virtual Football). Real money only. */
export async function placeCupBetAction(round: number, picks: { match: number; outcome: string; odds: number }[], stakeText: string): Promise<VirtualState> {
  const user = await requireUser();
  const naira = Number(String(stakeText ?? "").replace(/[,\s₦]/g, ""));
  if (!Number.isFinite(naira) || naira <= 0) return { error: "Enter your stake." };
  if (!Number.isInteger(round) || !Array.isArray(picks) || picks.length > 8) return { error: "Your slip couldn't be read. Refresh and try again." };
  const cfg = await getSettings();
  if (!cfg.realBetting || !cfg.virtualReal) return { error: "The Nations Cup isn't available right now." };
  const closed = await gameBlock("cup", Math.round(naira * 100));
  if (closed) return { error: closed };
  const ip = await clientIp();
  const r = await placeCupBet(user.id, round, picks.map((p) => ({ match: Number(p.match), outcome: String(p.outcome), odds: Number(p.odds) })), Math.round(naira * 100), betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/cup");
  return { success: `Bet ${r.ref} placed. Good luck!` };
}
