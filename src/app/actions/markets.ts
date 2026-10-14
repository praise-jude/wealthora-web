"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { addAlert, removeAlert } from "@/server/markets";

export type AlertState = { error?: string; success?: string } | undefined;

export async function addAlertAction(_prev: AlertState, form: FormData): Promise<AlertState> {
  const user = await requireUser();
  const target = Number(String(form.get("target") ?? "").replace(/[,\s₦]/g, ""));
  const r = await addAlert(user.id, String(form.get("asset") ?? ""), String(form.get("direction") ?? ""), target);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/markets");
  return { success: "Alert set. We'll tell you as soon as the price gets there." };
}

export async function removeAlertAction(id: string): Promise<void> {
  const user = await requireUser();
  await removeAlert(user.id, String(id).slice(0, 40));
  revalidatePath("/dashboard/markets");
}
