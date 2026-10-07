"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { transact } from "@/server/appwrite";
import { clientIp, requireAdmin } from "@/server/auth";
import { createTip, removeTip } from "@/server/tips";

export type TipState = { error?: string; success?: string } | undefined;

const refresh = () => {
  revalidatePath("/");
  revalidatePath("/dashboard/sports");
  revalidatePath("/admin/sportsbook");
};

/** Feature a slip (by its booking code) on the home and Sports pages. */
export async function createTipAction(_prev: TipState, form: FormData): Promise<TipState> {
  const admin = await requireAdmin("sportsbook.manage");
  const title = String(form.get("title") ?? "");
  const code = String(form.get("code") ?? "");
  const r = await createTip(title, String(form.get("note") ?? ""), code, admin.id);
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: admin, action: `featured picks "${title.trim().slice(0, 80)}" (booking code ${code.trim().toUpperCase()})`, ip: await clientIp() })]);
  refresh();
  return { success: "Featured. It shows on the home and Sports pages until one of its matches kicks off." };
}

export async function removeTipAction(id: string): Promise<TipState> {
  const admin = await requireAdmin("sportsbook.manage");
  const r = await removeTip(String(id).slice(0, 40));
  if (!r.ok) return { error: r.error };
  await transact([auditOp({ actor: admin, action: "removed featured picks", target: id, ip: await clientIp() })]);
  refresh();
  return { success: "Removed." };
}
