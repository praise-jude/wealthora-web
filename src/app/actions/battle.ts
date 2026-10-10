"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { makePick, type BattleResult } from "@/server/battle";
import { gameBlock } from "@/server/gamecontrols";

export async function battlePickAction(fixtureId: string, market: string, outcome: string, odds: number): Promise<BattleResult> {
  const user = await requireUser();
  const closed = await gameBlock("battle");
  if (closed) return { ok: false, error: "The Tipster Battle is paused right now." };
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(fixtureId)) || !Number.isInteger(odds)) return { ok: false, error: "Pick one of the outcomes shown." };
  const r = await makePick({ id: user.id, name: user.name }, fixtureId, String(market), String(outcome), odds);
  revalidatePath("/dashboard/battle");
  revalidatePath("/battle");
  return r;
}
