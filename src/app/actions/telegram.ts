"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { audit } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { setTelegramWebhook } from "@/server/telegram";

export type TelegramState = { error?: string; success?: string } | undefined;

/** Register this site's webhook URL with Telegram. Super admin only; the URL is built from the address the admin is using. */
export async function activateTelegramWebhook(): Promise<TelegramState> {
  const admin = await requireAdmin("settings.manage");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (!host || host.startsWith("localhost")) return { error: "Open the admin from your live website address (not localhost) so Telegram can reach it." };
  const url = `https://${host}/api/webhooks/telegram`;
  const r = await setTelegramWebhook(url);
  await audit({ actor: admin, action: r.ok ? `activated the Telegram webhook (${url})` : `tried to activate the Telegram webhook: ${r.message}`, ip: await clientIp() });
  revalidatePath("/admin/system-health");
  return r.ok ? { success: `Webhook activated: ${url}` } : { error: r.message };
}
