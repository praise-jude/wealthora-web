"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { deleteMedia } from "@/server/media";

/** Delete an uploaded photo. */
export async function deletePhoto(id: string): Promise<{ error?: string; success?: string }> {
  const admin = await requireAdmin("content.manage");
  if (!/^[a-f0-9]{20}$/.test(id)) return { error: "Unknown photo." };
  await deleteMedia(id);
  await audit({ actor: admin, action: `deleted photo /media/${id}`, ip: await clientIp() });
  revalidatePath("/admin/content");
  return { success: "Deleted." };
}
