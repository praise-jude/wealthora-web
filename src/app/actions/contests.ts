"use server";

import { headers } from "next/headers";
import { enterContest } from "@/server/contests";

/** Public: a player enters a white-label contest on its page (no account needed). */
export async function enterContestAction(id: string, input: { name: string; phone: string; picks: Record<string, string> }): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 64) || null;
  return enterContest(String(id).slice(0, 40), { name: String(input?.name ?? ""), phone: String(input?.phone ?? ""), picks: input?.picks && typeof input.picks === "object" ? input.picks : {} }, ip);
}
