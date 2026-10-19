"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { removePlay, savePlay } from "@/server/tipplays";

/** Note (or change) a tip the member bet: stake in naira, the odds they got. */
export async function savePlayAction(tipId: string, stake: number, odds: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  const r = await savePlay(user.id, String(tipId), Number(stake), Number(odds));
  if (r.ok) revalidatePath("/dashboard/tip-tracker");
  return r;
}

export async function removePlayAction(tipId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!(await removePlay(user.id, String(tipId)))) return { ok: false, error: "That tip has already been graded." };
  revalidatePath("/dashboard/tip-tracker");
  return { ok: true };
}
