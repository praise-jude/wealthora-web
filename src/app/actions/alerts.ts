"use server";

import { revalidatePath } from "next/cache";
import { update } from "@/server/appwrite";
import { requireUser } from "@/server/auth";
import { pushToUser, removeSubscription, saveSubscription } from "@/server/push";

export type AlertsState = { error?: string; success?: string } | undefined;

/** Save which extra alerts the member wants (email, SMS, WhatsApp). In-app notifications are always on. */
export async function saveAlertPrefs(_prev: AlertsState, form: FormData): Promise<AlertsState> {
  const user = await requireUser();
  const sms = form.get("sms") === "on";
  const whatsapp = form.get("whatsapp") === "on";
  if ((sms || whatsapp) && !user.phone) return { error: "Add your phone number on your Profile page first." };
  await update("users", user.id, { notify_email: form.get("email") === "on", notify_sms: sms, notify_whatsapp: whatsapp, notify_tips: form.get("tips") === "on" });
  revalidatePath("/dashboard/settings");
  return { success: "Saved." };
}

/** Remember this browser for push alerts, and send one straight away so the member sees it working. */
export async function subscribePush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<AlertsState> {
  const user = await requireUser();
  if (typeof sub?.endpoint !== "string" || typeof sub.p256dh !== "string" || typeof sub.auth !== "string") return { error: "This browser didn't give us what we need for push alerts." };
  const ok = await saveSubscription(user.id, { endpoint: sub.endpoint.slice(0, 1000), p256dh: sub.p256dh.slice(0, 200), auth: sub.auth.slice(0, 100) });
  if (!ok) return { error: "Push alerts aren't supported by this browser's push service." };
  await pushToUser(user.id, { title: "Push alerts are on", body: "You'll get bet results and payment updates here.", url: "/dashboard/notifications" }).catch(() => 0);
  return { success: "Push alerts are on for this device. A test alert is on its way." };
}

/** One tap on the AI Tips page: tick "Daily AI Tips" for the signed-in member. */
export async function enableTipsAlerts(): Promise<AlertsState> {
  const user = await requireUser();
  await update("users", user.id, { notify_tips: true });
  revalidatePath("/dashboard/settings");
  revalidatePath("/tips");
  return { success: "Done! Today's tips will come to you every morning." };
}

export async function unsubscribePush(endpoint: string): Promise<AlertsState> {
  const user = await requireUser();
  if (typeof endpoint === "string") await removeSubscription(user.id, endpoint.slice(0, 1000));
  return { success: "Push alerts are off for this device." };
}
