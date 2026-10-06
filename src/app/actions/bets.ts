"use server";

import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { K } from "@/lib/betting";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { placeBet, type Pick } from "@/server/betting";
import { getSettings } from "@/server/settings";

export type BetState = { error?: string; success?: string; oddsChanged?: boolean } | undefined;

/**
 * Place the bet slip from the Funding wallet (or the demo balance while real-money betting is switched off). The browser only says WHICH picks and the odds it was shown;
 * the server looks up the real odds, checks the fixtures are still open and the balance is enough, and refuses on any mismatch.
 */
export async function placeBetAction(_prev: BetState, form: FormData): Promise<BetState> {
  const user = await requireUser();

  let picks: Pick[];
  try {
    const raw: unknown = JSON.parse(String(form.get("picks") ?? "[]"));
    if (!Array.isArray(raw) || raw.length > 50) throw new Error("bad");
    picks = raw.map((p) => {
      const x = p as { selectionId?: unknown; odds?: unknown };
      if (typeof x?.selectionId !== "string" || x.selectionId.length > 80 || typeof x.odds !== "number" || !Number.isInteger(x.odds)) throw new Error("bad");
      return { selectionId: x.selectionId, odds: x.odds };
    });
  } catch {
    return { error: "Your bet slip couldn't be read. Refresh the page and try again." };
  }

  const text = String(form.get("stake") ?? "").replace(/,/g, "").trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter your stake as an amount, for example 500." };
  const stake = Math.round(Number(text) * K);

  const ip = await clientIp();
  const real = (await getSettings()).realBetting;
  const r = await placeBet(user.id, picks, stake, (action, target) => auditOp({ actor: user, action, target, ip }), real ? "real" : "demo");
  if (!r.ok) return { error: r.error, oddsChanged: r.oddsChanged };

  revalidatePath("/dashboard/sports");
  revalidatePath("/dashboard/bets");
  revalidatePath("/dashboard", "layout");
  return { success: `Bet placed. Reference ${r.ref}. If it wins it pays ${formatMoney(r.potential / K, "NGN", 2)}${real ? "" : " (demo)"}.` };
}
