"use server";

import { revalidatePath } from "next/cache";
import { audit, auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { gameBlock } from "@/server/gamecontrols";
import { betLimits, getSettings } from "@/server/settings";
import { closeSpecialNow, createSpecial, placeSpecialBet, settleSpecial } from "@/server/specials";

export type SpState = { error?: string; success?: string } | undefined;
const kobo = (text: string) => {
  const n = Number(String(text).replace(/[,\s₦]/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
};
const okId = (id: string) => /^[a-zA-Z0-9]{1,40}$/.test(id);

/** A member backs one option of a special (real money only). */
export async function specialBetAction(id: string, key: string, odds: number, stakeText: string): Promise<SpState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { error: "Betting isn't available right now." };
  if (!okId(id) || !/^o\d{1,2}$/.test(key) || !Number.isInteger(odds)) return { error: "Your pick couldn't be read. Refresh and try again." };
  const stake = kobo(stakeText);
  if (!stake) return { error: "Enter your stake." };
  const closed = await gameBlock("specials", stake);
  if (closed) return { error: closed };
  const ip = await clientIp();
  const r = await placeSpecialBet(user.id, id, key, odds, stake, betLimits(cfg), (action, target) => auditOp({ actor: user, action, target, ip }));
  if (!r.ok) return { error: r.error };
  revalidatePath("/dashboard/specials");
  return { success: `Bet ${r.ref} placed. It pays ₦${(r.potential / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })} if it wins.` };
}

/** "2026-10-10T18:00" typed in Nigeria time → ISO. */
const lagos = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) ? new Date(`${t}:00+01:00`).toISOString() : "";
};

export async function createSpecialAction(_prev: SpState, form: FormData): Promise<SpState> {
  const admin = await requireAdmin("sportsbook.manage");
  // One option per line: "Osimhen scores 2+ | 3.50"
  const options = String(form.get("options") ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(.*?)[|,@\t]\s*([\d.]+)\s*$/);
      return m ? { label: m[1]!.trim(), odds: Math.round(Number(m[2]) * 100) } : { label: l, odds: NaN };
    });
  if (options.some((o) => !Number.isFinite(o.odds))) return { error: 'Write each option on its own line as "Option | price", e.g. "Yes | 1.80".' };
  const max = kobo(String(form.get("maxStake") ?? ""));
  const title = String(form.get("title") ?? "");
  const r = await createSpecial({ title, category: String(form.get("category") ?? ""), closesAt: lagos(form.get("closes")), options, maxStake: max || null }, admin.id);
  if (!r.ok) return { error: r.error };
  await audit({ actor: admin, action: `created special "${title.slice(0, 80)}"`, target: r.id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/specials");
  revalidatePath("/dashboard/specials");
  return { success: r.message };
}

export async function settleSpecialAction(id: string, result: string): Promise<SpState> {
  const admin = await requireAdmin("sportsbook.manage");
  if (!okId(id) || !(result === "void" || /^o\d{1,2}$/.test(result))) return { error: "Pick the winning option." };
  const r = await settleSpecial(id, result);
  if (!r.ok) return { error: r.error };
  await audit({ actor: admin, action: `${result === "void" ? "voided" : `settled (${result})`} special`, target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/specials");
  revalidatePath("/dashboard/specials");
  return { success: r.message };
}

export async function closeSpecialAction(id: string): Promise<SpState> {
  const admin = await requireAdmin("sportsbook.manage");
  if (!okId(id) || !(await closeSpecialNow(id))) return { error: "That special isn't open." };
  await audit({ actor: admin, action: "closed betting on special", target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/specials");
  revalidatePath("/dashboard/specials");
  return { success: "Betting closed. Settle it when the result is known." };
}
