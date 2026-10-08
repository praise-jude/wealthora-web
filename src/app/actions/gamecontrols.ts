"use server";

import { revalidatePath } from "next/cache";
import { GAMES, gameName, type GameControls } from "@/lib/gamecontrols";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { transact } from "@/server/appwrite";
import { getGameControls, saveGameControls } from "@/server/gamecontrols";

export type GameControlsState = { error?: string; success?: string } | undefined;

/** Save the Game controls table: for each game, open or closed and its own most-per-bet (empty = the site's maximum stake). */
export async function saveGameControlsAction(_prev: GameControlsState, form: FormData): Promise<GameControlsState> {
  const admin = await requireAdmin("sportsbook.manage");
  const next: GameControls = {};
  for (const g of GAMES) {
    const text = String(form.get(`max:${g.key}`) ?? "").replace(/[,\s₦]/g, "");
    if (text && !/^\d{1,9}$/.test(text)) return { error: `${g.name}: enter the most per bet as a whole naira amount, or leave it empty.` };
    const max = text ? Number(text) * 100 : null;
    if (max !== null && max < 1000) return { error: `${g.name}: the most per bet can't be below ₦10.` };
    next[g.key] = { off: form.get(`on:${g.key}`) !== "on", max };
  }
  const before = await getGameControls();
  const changes = GAMES.flatMap((g) => {
    const a = before[g.key] ?? { off: false, max: null }, b = next[g.key]!;
    const out: string[] = [];
    if (a.off !== b.off) out.push(`${b.off ? "closed" : "opened"} ${gameName(g.key)}`);
    if (a.max !== b.max) out.push(`${gameName(g.key)} max ${b.max ? `₦${(b.max / 100).toLocaleString("en-US")}` : "site limit"}`);
    return out;
  });
  if (!changes.length) return { success: "Nothing changed." };
  await saveGameControls(next, admin.id);
  await transact([auditOp({ actor: admin, action: `game controls: ${changes.join(", ")}`.slice(0, 900), ip: await clientIp() })]);
  revalidatePath("/admin/games");
  revalidatePath("/dashboard/games");
  return { success: `Saved: ${changes.join(", ")}.` };
}
