"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { setFavourite, type FavKind } from "@/server/favourites";
import { copyBet, follow, setTipster } from "@/server/tipsters";

export type SocialState = { error?: string; success?: string; code?: string } | undefined;

export async function setTipsterAction(on: boolean): Promise<SocialState> {
  const user = await requireUser();
  await setTipster(user.id, on === true);
  revalidatePath("/dashboard/tipsters");
  return { success: on ? "You're now a public tipster. Others can see your bets (never your stakes) and copy them." : "You're no longer a public tipster." };
}

export async function followAction(tipsterId: string, on: boolean): Promise<SocialState> {
  const user = await requireUser();
  const r = await follow(user.id, String(tipsterId).slice(0, 40), on === true);
  if (!r.ok) return { error: r.error };
  revalidatePath(`/dashboard/tipsters/${tipsterId}`);
  return { success: on ? "Following. You'll get a notification when they place a bet." : "Unfollowed." };
}

export async function copyBetAction(betId: string): Promise<SocialState> {
  const user = await requireUser();
  const r = await copyBet(user.id, String(betId).slice(0, 40));
  return r.ok ? { code: r.code } : { error: r.error };
}

export async function favouriteAction(kind: FavKind, name: string, on: boolean): Promise<SocialState> {
  const user = await requireUser();
  const r = await setFavourite(user.id, kind, String(name), on === true);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/sports");
  return { success: on ? "Added to favourites." : "Removed from favourites." };
}
