"use server";

import { revalidatePath } from "next/cache";
import { first, Q } from "@/server/appwrite";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { deleteMedia } from "@/server/media";

/** Delete an uploaded photo. Refused while a property still uses it, so no listing is left with a broken picture. */
export async function deletePhoto(id: string): Promise<{ error?: string; success?: string }> {
  const admin = await requireAdmin("content.manage");
  if (!/^[a-f0-9]{20}$/.test(id)) return { error: "Unknown photo." };
  const inUse = await first("properties", [Q.equal("image_url", `/media/${id}`)]);
  if (inUse) return { error: "A property still uses this photo. Change that property's photo first." };
  await deleteMedia(id);
  await audit({ actor: admin, action: `deleted photo /media/${id}`, ip: await clientIp() });
  revalidatePath("/admin/content");
  return { success: "Deleted." };
}
