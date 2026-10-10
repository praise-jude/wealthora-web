"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { setReview, submitReview } from "@/server/proof";

export async function submitReviewAction(rating: number, text: string, city: string): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const r = await submitReview({ id: user.id, name: user.name }, Number(rating), String(text ?? ""), String(city ?? ""));
  revalidatePath("/dashboard");
  return r;
}

export async function setReviewAction(id: string, status: "approved" | "hidden"): Promise<{ error?: string }> {
  const admin = await requireAdmin("content.manage");
  if (!/^[A-Za-z0-9]{1,80}$/.test(id) || (status !== "approved" && status !== "hidden") || !(await setReview(id, status))) return { error: "That review wasn't found." };
  await audit({ actor: admin, action: `${status === "approved" ? "approved" : "hid"} a member review`, target: id, ip: await clientIp() }).catch(() => {});
  revalidatePath("/admin/content");
  revalidatePath("/");
  revalidatePath("/proof");
  return {};
}
