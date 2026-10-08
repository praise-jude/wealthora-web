"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { acceptDuel, cancelDuel, createDuel, type DuelResult } from "@/server/duels";
import { gameBlock } from "@/server/gamecontrols";
import { betLimits, getSettings } from "@/server/settings";

const kobo = (text: string) => {
  const n = Number(String(text).replace(/[,\s₦]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const OFF = { ok: false as const, error: "Duels aren't available right now." };

async function log(user: Awaited<ReturnType<typeof requireUser>>, action: string, target: string) {
  await audit({ actor: user, action, target, ip: await clientIp() }).catch(() => {});
}

export async function createDuelAction(fixtureId: string, pick: string, stakeText: string, message: string): Promise<DuelResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return OFF;
  if (!/^[a-zA-Z0-9_-]{1,40}$/.test(fixtureId)) return { ok: false, error: "Pick a match." };
  const stake = kobo(stakeText);
  if (!stake) return { ok: false, error: "Enter your stake." };
  const closed = await gameBlock("duels", stake);
  if (closed) return { ok: false, error: closed };
  const r = await createDuel({ id: user.id, name: user.name }, fixtureId, pick, stake, String(message ?? ""), betLimits(cfg));
  if (r.ok) await log(user, `made duel ${r.code}`, r.code);
  revalidatePath("/dashboard/duels");
  return r;
}

export async function acceptDuelAction(code: string): Promise<DuelResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return OFF;
  const c = String(code ?? "").trim().toUpperCase();
  const closed = await gameBlock("duels");
  if (closed) return { ok: false, error: closed };
  const r = await acceptDuel({ id: user.id, name: user.name }, c);
  if (r.ok) await log(user, `accepted duel ${r.code}`, r.code);
  revalidatePath("/dashboard/duels");
  revalidatePath(`/dashboard/duels/${c}`);
  return r;
}

export async function cancelDuelAction(code: string): Promise<DuelResult> {
  const user = await requireUser();
  const r = await cancelDuel(user.id, String(code ?? "").trim().toUpperCase());
  revalidatePath("/dashboard/duels");
  return r;
}
