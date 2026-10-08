"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { addSponsor, setSponsor } from "@/server/sponsors";

export type SponsorState = { error?: string; success?: string } | undefined;

export async function addSponsorAction(_prev: SponsorState, form: FormData): Promise<SponsorState> {
  const admin = await requireAdmin("content.manage");
  const logo = form.get("logo");
  if (!(logo instanceof File) || logo.size === 0) return { error: "Choose the sponsor's logo (JPG, PNG or WebP)." };
  const name = String(form.get("name") ?? "");
  const r = await addSponsor(name, String(form.get("url") ?? ""), String(form.get("tier") ?? "partner"), logo);
  if (!r.ok) return { error: r.error };
  await audit({ actor: admin, action: `added sponsor ${name.trim().slice(0, 80)}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/");
  revalidatePath("/admin/content");
  return { success: `${name.trim()} added. It shows on the home page now.` };
}

export async function sponsorAction(id: string, action: "show" | "hide" | "delete"): Promise<SponsorState> {
  const admin = await requireAdmin("content.manage");
  if (!/^[a-zA-Z0-9]{1,40}$/.test(id) || !["show", "hide", "delete"].includes(action)) return { error: "That sponsor wasn't found." };
  if (!(await setSponsor(id, action))) return { error: "That sponsor wasn't found." };
  await audit({ actor: admin, action: `${action === "delete" ? "removed" : action === "hide" ? "hid" : "showed"} sponsor ${id}`, ip: await clientIp() }).catch(() => {});
  revalidatePath("/");
  revalidatePath("/admin/content");
  return { success: "Saved." };
}
