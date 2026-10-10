"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { setAmbassador } from "@/server/ambassador";
import { gameOff } from "@/server/gamecontrols";

export async function joinAmbassadorAction(on: boolean): Promise<{ ok: boolean; message?: string; error?: string }> {
  const user = await requireUser();
  if (on && (await gameOff("ambassador"))) return { ok: false, error: "The Ambassador programme is paused right now." };
  await setAmbassador(user.id, Boolean(on));
  revalidatePath("/dashboard/ambassador");
  return { ok: true, message: on ? "Welcome, Ambassador! Share your link and climb the table." : "You've left the Ambassador table. Your link still works." };
}
