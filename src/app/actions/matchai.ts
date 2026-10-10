"use server";

import { clientIp } from "@/server/auth";
import { askAboutMatch, type MatchAiResult } from "@/server/matchai";

/** Public (no sign-in): limited per visitor and per day inside askAboutMatch. */
export async function askMatchAction(fixtureId: string, question: string): Promise<MatchAiResult> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(fixtureId))) return { ok: false, error: "That match wasn't found." };
  return askAboutMatch(String(fixtureId), String(question ?? ""), (await clientIp()) || "unknown");
}
