"use server";

import { requireUser } from "@/server/auth";
import { toggleFollow } from "@/server/reminders";

export async function toggleReminderAction(fixtureId: string): Promise<{ ok: true; following: boolean } | { ok: false; error: string }> {
  const user = await requireUser();
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(String(fixtureId))) return { ok: false, error: "Unknown match." };
  return toggleFollow(user.id, String(fixtureId));
}
