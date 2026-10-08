"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { enterFantasy, type FantasyResult, type FPick } from "@/server/fantasy";
import { gameBlock } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export async function enterFantasyAction(picks: FPick[], captain: number): Promise<FantasyResult> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { ok: false, error: "Fantasy 5 isn't available right now." };
  const closed = await gameBlock("fantasy");
  if (closed) return { ok: false, error: closed };
  if (!Array.isArray(picks)) return { ok: false, error: "Pick your teams." };
  const clean = picks.slice(0, 6).map((p) => ({ fixture: String(p?.fixture ?? "").slice(0, 40), side: p?.side === "away" ? ("away" as const) : ("home" as const) }));
  const r = await enterFantasy({ id: user.id, name: user.name }, clean, Number(captain));
  if (r.ok) await audit({ actor: user, action: "entered Naija Fantasy 5", ip: await clientIp() }).catch(() => {});
  revalidatePath("/dashboard/fantasy");
  return r;
}
