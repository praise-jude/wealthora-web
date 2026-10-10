"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { clearPicks, savePicks, settlePicks, type UserPick } from "@/server/picks";
import { isDemoFixture } from "@/server/betting";
import { get } from "@/server/appwrite";

/** Save (or change) the member's picks for a match. Free, no money, and locked at kick-off. */
export async function saveMyPicks(
  fixtureId: string,
  picks: UserPick[],
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const f = await get<{ $id: string; home: string; away: string; league: string; starts_at: string }>("fixtures", fixtureId).catch(() => null);
  if (!f || isDemoFixture(f)) return { ok: false, error: "That match isn't available." };
  const r = await savePicks(
    user.id,
    { id: f.$id, home: f.home, away: f.away, league: f.league, startsAt: f.starts_at },
    picks,
    () => Date.parse(f.starts_at) <= Date.now(),
  );
  if (!r.ok) return r;
  revalidatePath("/dashboard/predictions");
  revalidatePath(`/dashboard/match/${fixtureId}`);
  return { ok: true, message: "Picks saved. You can change them any time before kick-off." };
}

/** Remove the member's picks for a match. */
export async function clearMyPicks(fixtureId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await requireUser();
  await clearPicks(user.id, fixtureId);
  revalidatePath("/dashboard/predictions");
  revalidatePath(`/dashboard/match/${fixtureId}`);
  return { ok: true };
}

/** Settle the caller's own finished picks now, rather than waiting for the next background run. */
export async function settleMyPicks(): Promise<{ ok: true; message: string }> {
  await requireUser();
  const n = await settlePicks().catch(() => 0);
  revalidatePath("/dashboard/predictions");
  return { ok: true, message: n ? `Settled ${n} of your picks against the results.` : "Nothing to settle yet." };
}
