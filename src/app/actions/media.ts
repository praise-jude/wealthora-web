"use server";

import { revalidatePath } from "next/cache";
import { get, nowIso, op, transact, type Op } from "@/server/appwrite";
import { audit, auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { deleteMedia } from "@/server/media";
import { clearSettingsCache, getSettings } from "@/server/settings";

type Result = { error?: string; success?: string };
const MAX_BANNERS = 3;

async function saveOps(key: string, value: string, adminId: string): Promise<Op> {
  const row = { value, updated_by: adminId, updated_at: nowIso() };
  // An empty list is stored as a single space: the column can't be empty.
  const data = { ...row, value: value || " " };
  return (await get("settings", key)) ? op.update("settings", key, data) : op.create("settings", key, data);
}

/**
 * Choose where an uploaded photo shows on the landing page: the main picture behind the headline ("hero"), one of up to three
 * banner slides ("banner"), or nowhere ("none").
 */
export async function setLandingPhoto(id: string, slot: "hero" | "banner" | "none"): Promise<Result> {
  const admin = await requireAdmin("content.manage");
  if (typeof id !== "string" || !/^[a-f0-9]{20}$/.test(id) || !["hero", "banner", "none"].includes(slot)) return { error: "Unknown photo." };
  if (!(await get("media", id))) return { error: "That photo no longer exists." };
  const url = `/media/${id}`;
  const cfg = await getSettings();
  let hero = cfg.heroImage === url ? "" : cfg.heroImage;
  let banners = cfg.bannerImages.filter((b) => b !== url);
  if (slot === "hero") hero = url;
  if (slot === "banner") {
    if (banners.length >= MAX_BANNERS) return { error: `The banner already has ${MAX_BANNERS} pictures. Take one off first.` };
    banners = [...banners, url];
  }
  await transact([
    await saveOps("landingHero", hero, admin.id),
    await saveOps("landingBanners", banners.join(","), admin.id),
    auditOp({ actor: admin, action: slot === "none" ? `took photo ${url} off the landing page` : `put photo ${url} on the landing page (${slot === "hero" ? "main picture" : "banner"})`, ip: await clientIp() }),
  ]);
  clearSettingsCache();
  revalidatePath("/admin/content");
  revalidatePath("/");
  return { success: slot === "hero" ? "This is now the main picture on the landing page." : slot === "banner" ? "Added to the landing page banner." : "Taken off the landing page." };
}

/** Delete an uploaded photo. If it was showing on the landing page it comes off there too. */
export async function deletePhoto(id: string): Promise<Result> {
  const admin = await requireAdmin("content.manage");
  if (!/^[a-f0-9]{20}$/.test(id)) return { error: "Unknown photo." };
  const url = `/media/${id}`;
  const cfg = await getSettings();
  if (cfg.heroImage === url || cfg.bannerImages.includes(url)) {
    await transact([
      await saveOps("landingHero", cfg.heroImage === url ? "" : cfg.heroImage, admin.id),
      await saveOps("landingBanners", cfg.bannerImages.filter((b) => b !== url).join(","), admin.id),
    ]);
    clearSettingsCache();
    revalidatePath("/");
  }
  await deleteMedia(id);
  await audit({ actor: admin, action: `deleted photo ${url}`, ip: await clientIp() });
  revalidatePath("/admin/content");
  return { success: "Deleted." };
}
