"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { createPromo, stopPromo } from "@/server/promotions";

export type PromoState = { error?: string; success?: string } | undefined;
const num = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").replace(/[,\s₦%×x]/gi, "");
  return t === "" ? undefined : Number(t);
};
/** "2026-10-10T18:00" typed in Nigeria time → ISO. */
const lagos = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "");
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(t) ? new Date(`${t}:00+01:00`).toISOString() : "";
};

export async function createPromoAction(_prev: PromoState, form: FormData): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  const kind = String(form.get("kind") ?? "");
  const cap = num(form.get("cap")), minStake = num(form.get("minStake"));
  const r = await createPromo(
    {
      title: String(form.get("title") ?? ""), kind, banner: String(form.get("banner") ?? ""), startsAt: lagos(form.get("starts")), endsAt: lagos(form.get("ends")),
      params: { mult: num(form.get("mult")), pct: num(form.get("pct")), cap: cap !== undefined ? Math.round(cap * 100) : undefined, minStake: minStake !== undefined ? Math.round(minStake * 100) : undefined, league: String(form.get("league") ?? ""), bonusPct: num(form.get("bonusPct")) },
    },
    admin.id,
  );
  if (!r.ok) return { error: r.error };
  await audit({ actor: admin, action: `created promotion "${String(form.get("title") ?? "").slice(0, 80)}" (${kind})`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/promotions");
  revalidatePath("/dashboard/sports");
  revalidatePath("/");
  return { success: "Promotion saved. It shows to members from its start time." };
}

export async function stopPromoAction(id: string): Promise<PromoState> {
  const admin = await requireAdmin("rewards.manage");
  if (!/^[a-zA-Z0-9]{1,40}$/.test(id) || !(await stopPromo(id))) return { error: "That promotion wasn't found." };
  await audit({ actor: admin, action: `stopped promotion ${id}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/promotions");
  revalidatePath("/dashboard/sports");
  revalidatePath("/");
  return { success: "Stopped." };
}
