"use server";

import { clientIp } from "@/server/auth";
import { checkCode, type CheckResult } from "@/server/ticketcheck";

/** Public ticket / booking-code check. No login needed; nothing personal is returned. */
export async function checkCodeAction(code: string): Promise<CheckResult> {
  return checkCode(String(code ?? "").slice(0, 20), await clientIp());
}
