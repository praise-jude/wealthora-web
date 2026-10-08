"use server";

import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { CASHOUT_PORTIONS, combinedOdds, K } from "@/lib/betting";
import { auditOp } from "@/server/audit";
import { clientIp, requireAgent, requireUser } from "@/server/auth";
import { findCustomer } from "@/server/shop";
import { cashOut, createBooking, loadBooking, placeBet, setAutoCashOut, type Pick } from "@/server/betting";
import { betLimits, getSettings } from "@/server/settings";
import { effectiveBoostTop, liveSpecials } from "@/server/promotions";
import { shareBet } from "@/server/shares";
import { notifyFollowers } from "@/server/tipsters";

/** A slip loaded from a public tipster's booking code, placed with only picks from that code: the tipster earns a share if it wins. */
async function copiedFrom(code: string, picks: Pick[], bps: number): Promise<{ from: string; bps: number } | null> {
  if (!bps || !/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return null;
  const { get } = await import("@/server/appwrite");
  const row = await get<{ picks: string; created_by: string | null }>("bookings", code);
  if (!row?.created_by) return null;
  const tipster = await get<{ tipster: boolean | null }>("users", row.created_by);
  if (!tipster?.tipster) return null;
  const inCode = new Set(JSON.parse(row.picks) as string[]);
  return picks.length > 0 && picks.every((p) => inCode.has(p.selectionId)) ? { from: row.created_by, bps } : null;
}

export type BetState = { error?: string; success?: string; oddsChanged?: boolean; ref?: string } | undefined;

const refresh = () => {
  revalidatePath("/dashboard/sports");
  revalidatePath("/dashboard/bets");
  revalidatePath("/dashboard", "layout");
};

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

  // An agent at their counter placing the bet into one of their customers' accounts, paid from the agent's own balance.
  const customerText = String(form.get("customer") ?? "").trim();
  let customer: { id: string; name: string } | null = null;
  // Agent counter with no customer given: a cash ticket, kept under the agent's own account and paid out in cash by the agent.
  const cashTicket = form.has("customer") && !customerText;
  if (cashTicket) await requireAgent();
  if (form.has("customer") && customerText) {
    const agent = await requireAgent();
    const found = customerText ? await findCustomer(agent.id, customerText) : null;
    if (!found) return { error: "That isn't one of your customers. Check the phone number or email, or register them first." };
    if (found.disabled) return { error: "That customer's account is suspended." };
    customer = { id: found.$id, name: found.name };
  }

  const freeBetId = customer || cashTicket ? "" : String(form.get("freeBet") ?? "");
  // Edit Bet: the id of the member's open bet that this slip replaces.
  const editId = String(form.get("edit") ?? "");
  if (editId && !/^[a-zA-Z0-9]{1,40}$/.test(editId)) return { error: "The bet you're editing wasn't found." };
  if (freeBetId && !/^[a-zA-Z0-9]{1,40}$/.test(freeBetId)) return { error: "That free bet isn't available any more." };
  let stake = 0;
  if (!freeBetId) {
    const text = String(form.get("stake") ?? "").replace(/,/g, "").trim();
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter your stake as an amount, for example 500." };
    stake = Math.round(Number(text) * K);
  }

  const ip = await clientIp();
  const cfg = await getSettings();
  const real = cfg.realBetting;
  const r = await placeBet(customer?.id ?? user.id, picks, stake, (action, target) => auditOp({ actor: user, action, target, ip }), real ? "real" : "demo", {
    limits: betLimits(cfg),
    freeBetId: freeBetId || null,
    boost: cfg.accaBoost,
    liabilityCap: cfg.maxPickLiability * K,
    payerId: customer ? user.id : null,
    insurance: cfg.accaInsurance ? { minLegs: cfg.insuranceMinLegs, minOdds: 120, cap: cfg.insuranceCap * K } : null,
    replaceBetId: customer || cashTicket ? null : editId || null,
    boostTop: await effectiveBoostTop(cfg.accaBoostTop),
    specials: customer || cashTicket ? [] : await liveSpecials(),
    buyInsurance: !customer && !cashTicket && form.get("insure") === "1",
    copied: customer || cashTicket ? null : await copiedFrom(String(form.get("from") ?? ""), picks, cfg.tipsterShareBps),
    // Bet type from the slip: Flexi Cut (cut 1–3) or a system bet (combinations of k picks).
    cut: customer || cashTicket ? null : Number(form.get("cut") ?? 0) || null,
    system: customer || cashTicket ? null : Number(form.get("system") ?? 0) || null,
  });
  if (!r.ok) return { error: r.error, oddsChanged: r.oddsChanged };

  refresh();
  // Followers of a public tipster hear about the new bet.
  if (!customer && !cashTicket) void notifyFollowers(user.id, r.ref, picks.length, combinedOdds(picks.map((p) => p.odds)));
  if (customer || cashTicket) revalidatePath("/agent", "layout");
  const pays = formatMoney(r.potential / K, "NGN", 2);
  if (cashTicket) return { ref: r.ref, success: `Cash ticket ${r.ref} placed. Print it for the customer. If it wins, ${pays} comes into your balance and you pay the customer in cash on this ticket.` };
  if (customer) return { ref: r.ref, success: `Bet placed for ${customer.name}. Reference ${r.ref}. If it wins, ${pays} is paid into their wallet${real ? "" : " (demo)"}.` };
  return {
    ref: r.ref,
    success: `${editId ? "Bet updated" : "Bet placed"}. Reference ${r.ref}. If it wins it pays ${pays}${r.boostBps ? ` (includes a ${r.boostBps / 100}% accumulator boost)` : ""}${freeBetId ? " in winnings" : ""}${real ? "" : " (demo)"}.${r.insured ? ` Insured: if only one pick loses you get ${formatMoney(r.insured / K, "NGN", 2)} back${real ? " as a free bet" : ""}.` : ""}`,
  };
}

/** Bet on an admin's boosted combo exactly as offered, at its boosted price. */
export async function placeBoostedAction(tipId: string, odds: number, stakeText: string): Promise<BetState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.realBetting) return { error: "Boosted combos are only for real-money betting." };
  if (!/^[a-zA-Z0-9]{1,40}$/.test(String(tipId)) || !Number.isInteger(odds)) return { error: "That boosted combo wasn't found." };
  const text = String(stakeText ?? "").replace(/[,\s₦]/g, "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter your stake as an amount, for example 500." };
  const tip = await import("@/server/tips").then((m) => m.boostedPicks(tipId));
  if (!tip) return { error: "That boosted combo has closed." };
  const ip = await clientIp();
  const r = await placeBet(user.id, tip, Math.round(Number(text) * K), (action, target) => auditOp({ actor: user, action, target, ip }), "real", {
    limits: betLimits(cfg), liabilityCap: cfg.maxPickLiability * K, boosted: { tipId, odds },
  });
  if (!r.ok) return { error: r.error, oddsChanged: r.oddsChanged };
  refresh();
  return { ref: r.ref, success: `Boosted combo placed. Reference ${r.ref}. If every pick wins it pays ${formatMoney(r.potential / K, "NGN", 2)}.` };
}

export type CashOutState = { error?: string; success?: string; value?: number } | undefined;

/** Settle an open bet early. `expected` is the offer the member saw (kobo); a lower offer now is returned for them to confirm, never paid silently. */
/** Cash out all of a bet, or `portion` of what is still running (basis points: 2500, 5000, 7500 or 10000). */
export async function cashOutAction(betId: string, expected: number, portion = 10_000): Promise<CashOutState> {
  const user = await requireUser();
  if (typeof betId !== "string" || !/^[a-zA-Z0-9]{1,40}$/.test(betId) || typeof expected !== "number") return { error: "That bet wasn't found." };
  if (!(CASHOUT_PORTIONS as readonly number[]).includes(portion)) return { error: "Choose how much to cash out." };
  const cfg = await getSettings();
  if (!cfg.cashOut) return { error: "Cash out is switched off at the moment." };
  const ip = await clientIp();
  const r = await cashOut(user.id, betId, expected, cfg.cashOutMargin, (action, target) => auditOp({ actor: user, action, target, ip }), portion);
  if (!r.ok) return { error: r.error, value: r.value };
  refresh();
  return { success: `${portion === 10_000 ? "Cashed out" : "Part cashed out"} ${r.ref} for ${formatMoney(r.value / K, "NGN", 2)}.${portion === 10_000 ? "" : " The rest of the bet is still running."}` };
}

/** Cash the rest of a bet out automatically once the offer reaches `naira`. Empty switches it off. */
export async function autoCashOutAction(betId: string, naira: string): Promise<CashOutState> {
  const user = await requireUser();
  if (typeof betId !== "string" || !/^[a-zA-Z0-9]{1,40}$/.test(betId)) return { error: "That bet wasn't found." };
  if (!(await getSettings()).cashOut) return { error: "Cash out is switched off at the moment." };
  const text = String(naira ?? "").replace(/[,\s₦]/g, "");
  if (text && !/^\d{1,9}(\.\d{1,2})?$/.test(text)) return { error: "Enter an amount, for example 5000." };
  const r = await setAutoCashOut(user.id, betId, text ? Math.round(Number(text) * K) : null);
  if (!r.ok) return { error: r.error };
  refresh();
  return { success: text ? `Auto cash out set: when the offer reaches ${formatMoney(Number(text), "NGN", 2)} the bet is cashed out for you.` : "Auto cash out switched off." };
}

export type BookingState = { error?: string; code?: string } | undefined;

/** Turn the picks on a slip into a short code that anyone can load into their own slip. */
export async function createBookingAction(selectionIds: string[]): Promise<BookingState> {
  const user = await requireUser();
  if (!Array.isArray(selectionIds) || selectionIds.length > 50 || selectionIds.some((s) => typeof s !== "string" || s.length > 80)) return { error: "Your bet slip couldn't be read. Refresh the page and try again." };
  const r = await createBooking(user.id, selectionIds);
  return r.ok ? { code: r.code } : { error: r.error };
}

export type LoadBookingState = { error?: string; picks?: Record<string, string>; dropped?: number } | undefined;

/** The picks behind a booking code, ready to drop into the slip. */
export async function loadBookingAction(code: string): Promise<LoadBookingState> {
  await requireUser();
  const r = typeof code === "string" ? await loadBooking(code.slice(0, 20)) : null;
  if (!r) return { error: "That booking code wasn't found. Check it and try again." };
  if (Object.keys(r.picks).length === 0) return { error: "Betting has closed on every pick in that booking code." };
  return r;
}

export type ShareState = { error?: string; id?: string; code?: string | null } | undefined;

/** A public link and picture for one of your own bets. `amounts`: show the stake and winnings on it. */
export async function shareBetAction(betId: string, amounts: boolean): Promise<ShareState> {
  const user = await requireUser();
  if (typeof betId !== "string" || betId.length > 40) return { error: "That bet wasn't found." };
  const r = await shareBet(user.id, betId, amounts === true);
  return r.ok ? { id: r.id, code: r.code } : { error: r.error };
}
