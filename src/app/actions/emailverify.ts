"use server";

import { requireUser } from "@/server/auth";
import { sendEmailCheck } from "@/server/emailverify";
import { site } from "@/lib/site";

export async function resendEmailCheck(): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const r = await sendEmailCheck(user.id, site.url);
  return r.ok ? { ok: true, message: `Sent to ${user.email}. Open the link in it (check spam too).` } : r;
}
