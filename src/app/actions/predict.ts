"use server";

import { revalidatePath } from "next/cache";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser, type SessionUser } from "@/server/auth";
import type { AuditFn } from "@/server/betting";
import { cancelRound, createRound, payPrize, savePicks } from "@/server/predict";
import { getSettings } from "@/server/settings";

export type PredictState = { error?: string; success?: string } | undefined;

const refresh = () => {
  revalidatePath("/dashboard/predict");
  revalidatePath("/admin/predict");
  revalidatePath("/");
};
const auditAs = (admin: SessionUser, ip: string | null): AuditFn => (action, target) => auditOp({ actor: admin, action, target, ip });

/** A member's picks for the current round: { fixtureId: "home" | "draw" | "away" }. Jackpot rounds take the entry fee with the first picks. */
export async function savePicksAction(roundId: string, picks: Record<string, string>): Promise<PredictState> {
  const user = await requireUser();
  if (typeof roundId !== "string" || !picks || typeof picks !== "object" || Object.keys(picks).length > 20) return { error: "Your picks couldn't be read. Refresh and try again." };
  const r = await savePicks(roundId, user.id, picks);
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/predict");
  return { success: r.message };
}

export async function createRoundAction(_prev: PredictState, form: FormData): Promise<PredictState> {
  const admin = await requireAdmin("rewards.manage");
  const amountText = String(form.get("prizeAmount") ?? "").replace(/[,\s₦]/g, "");
  if (amountText && !/^\d{1,9}$/.test(amountText)) return { error: "Prize amount must be a whole number of naira, or leave it empty." };
  const nairaField = (name: string) => {
    const t = String(form.get(name) ?? "").replace(/[,\s₦%]/g, "");
    return t === "" ? 0 : /^\d{1,9}$/.test(t) ? Number(t) : NaN;
  };
  const fee = nairaField("entryFee"), house = nairaField("housePct"), guarantee = nairaField("guarantee");
  if ([fee, house, guarantee].some(Number.isNaN)) return { error: "Entry fee, house cut and guaranteed pool must be whole numbers." };
  const r = await createRound(
    {
      title: String(form.get("title") ?? ""),
      prize: String(form.get("prize") ?? ""),
      prizeAmount: amountText ? Number(amountText) * 100 : null,
      fixtureIds: form.getAll("match").map(String).slice(0, 30),
      entryFee: fee * 100,
      housePct: house,
      guarantee: guarantee * 100,
      realMoney: (await getSettings()).realBetting,
      airtime: form.get("prizeType") === "airtime",
      sponsor: String(form.get("sponsor") ?? ""),
    },
    admin.id,
    auditAs(admin, await clientIp()),
  );
  if (!r.ok) return { error: r.error };
  refresh();
  return { success: r.message };
}

export async function roundCommand(id: string, command: "cancel" | "pay"): Promise<PredictState> {
  const admin = await requireAdmin("rewards.manage");
  const audit = auditAs(admin, await clientIp());
  const r = command === "pay" ? await payPrize(id, audit) : await cancelRound(id, audit);
  if (!r.ok) return { error: r.error };
  refresh();
  revalidatePath("/admin/rewards");
  return { success: r.message };
}
