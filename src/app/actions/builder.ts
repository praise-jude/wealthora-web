"use server";

import { revalidatePath } from "next/cache";
import { builderPrice } from "@/lib/builder";
import { isEventMarket, K } from "@/lib/betting";
import { eventModel } from "@/server/playerstats";
import { formatMoney } from "@/lib/format";
import { getMany, listAll, Q } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { placeBet, type SelectionRow } from "@/server/betting";
import { betLimits, getSettings } from "@/server/settings";

const okIds = (ids: unknown): ids is string[] => Array.isArray(ids) && ids.length <= 6 && ids.every((x) => typeof x === "string" && x.length <= 80);

/** The Bet Builder price for these selections of one match (odds x100), or why it can't be built. */
export async function builderQuoteAction(selectionIds: string[]): Promise<{ odds: number; chance?: number } | { error: string }> {
  await requireUser();
  if (!okIds(selectionIds)) return { error: "Your picks couldn't be read." };
  const sels = await getMany<SelectionRow>("selections", selectionIds);
  if (sels.size !== selectionIds.length) return { error: "One of your picks is no longer offered." };
  const fixtures = new Set([...sels.values()].map((s) => s.fixture_id));
  if (fixtures.size !== 1) return { error: "A Bet Builder takes picks from one match only." };
  const all = await listAll<SelectionRow>("selections", [Q.equal("fixture_id", [...fixtures][0]!), Q.equal("status", "open")]);
  const ev = [...sels.values()].some((s) => isEventMarket(s.market)) ? await eventModel([...fixtures][0]!) : null;
  return builderPrice(Object.fromEntries(all.map((x) => [`${x.market}:${x.outcome}`, x.odds])), [...sels.values()].map((s) => ({ market: s.market, outcome: s.outcome, odds: s.odds })), ev);
}

export async function placeBuilderAction(selectionIds: string[], builderOdds: number, stakeText: string): Promise<{ error?: string; success?: string; ref?: string; oddsChanged?: boolean }> {
  const user = await requireUser();
  if (!okIds(selectionIds) || !Number.isInteger(builderOdds)) return { error: "Your picks couldn't be read." };
  const text = String(stakeText ?? "").replace(/,/g, "").trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter your stake as an amount, for example 500." };
  const cfg = await getSettings();
  if (!cfg.realBetting) return { error: "Bet Builder isn't available right now." };
  const sels = await getMany<SelectionRow>("selections", selectionIds);
  const ip = await clientIp();
  const r = await placeBet(
    user.id,
    selectionIds.map((id) => ({ selectionId: id, odds: sels.get(id)?.odds ?? 0 })),
    Math.round(Number(text) * K),
    (action, target) => auditOp({ actor: user, action, target, ip }),
    "real",
    { limits: betLimits(cfg), liabilityCap: cfg.maxPickLiability * K, builder: { odds: builderOdds } },
  );
  if (!r.ok) return { error: r.error, oddsChanged: r.oddsChanged };
  revalidatePath("/dashboard/bets");
  revalidatePath("/dashboard", "layout");
  return { ref: r.ref, success: `Bet Builder placed. Reference ${r.ref}. If every pick wins it pays ${formatMoney(r.potential / K, "NGN", 2)}.` };
}
