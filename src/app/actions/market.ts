"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { count, get, listAll, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, requireUser } from "@/server/auth";
import { portfolioTotal, snapshotOp } from "@/server/portfolio";
import { fundingBalance, kycOf } from "@/server/queries/dashboard";
import { getSettings } from "@/server/settings";

export type MarketState = { error?: string; success?: string } | undefined;
const K = 100;
const MAX_OPEN_LISTINGS = 10;

type Inv = { user_id: string; property_id: string; units: number; amount: number; current_value: number; status: string; created_at: string };
type Listing = { seller_id: string; investment_id: string; property_id: string; units: number; initial_units: number; unit_price: number; status: string };

const refresh = () => {
  revalidatePath("/dashboard/market");
  revalidatePath("/dashboard/investments");
  revalidatePath("/admin/market");
  revalidatePath("/dashboard", "layout");
};

/** How far a price may sit from the unit's current value, as a share (0.3 = 30%). */
const bandOk = (priceKobo: number, unitValueKobo: number, bandPct: number) => unitValueKobo > 0 && Math.abs(priceKobo / unitValueKobo - 1) <= bandPct / 100 + 1e-9;

/** List units you hold for other members to buy. Units on offer are reserved: you can't offer them twice. */
export async function createListing(investmentId: string, _prev: MarketState, form: FormData): Promise<MarketState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.marketEnabled) return { error: "The market is closed right now." };
  const units = Number(String(form.get("units") ?? "").replace(/,/g, "").trim());
  const price = Number(String(form.get("price") ?? "").replace(/[,₦\s]/g, ""));
  if (!Number.isInteger(units) || units < 1) return { error: "Enter how many whole units you want to sell." };
  if (!Number.isFinite(price) || price <= 0 || price > 1_000_000_000) return { error: "Enter your price per unit in naira." };
  if (form.get("ack") !== "on") return { error: "Please confirm you understand how the sale works." };
  if ((await kycOf(user.id)).status !== "verified") return { error: "Selling unlocks once your identity is verified." };

  return withLock(`inv:${investmentId}`, async (): Promise<MarketState> => {
    const inv = await get<Inv>("investments", investmentId);
    if (!inv || inv.user_id !== user.id || inv.status !== "active") return { error: "That holding isn't available to sell." };
    const heldDays = (Date.now() - new Date(inv.created_at).getTime()) / 86_400_000;
    if (heldDays < cfg.marketMinHoldDays) return { error: `You can sell these units after holding them for ${cfg.marketMinHoldDays} days (${Math.ceil(cfg.marketMinHoldDays - heldDays)} to go).` };
    const open = await listAll<{ units: number }>("listings", [Q.equal("investment_id", investmentId), Q.equal("status", "open"), Q.select(["units"])]);
    const available = inv.units - open.reduce((s, l) => s + l.units, 0);
    if (units > available) return { error: available > 0 ? `You have ${available.toLocaleString("en-US")} units free to sell.` : "All your units in this holding are already listed." };
    if ((await count("listings", [Q.equal("seller_id", user.id), Q.equal("status", "open")])) >= MAX_OPEN_LISTINGS) return { error: `You can have up to ${MAX_OPEN_LISTINGS} open listings at once.` };
    const unitValue = inv.current_value / inv.units;
    const priceKobo = Math.round(price * K);
    if (!bandOk(priceKobo, unitValue, cfg.marketBandPct)) {
      return { error: `Your price must be within ${cfg.marketBandPct}% of the current value of ${formatMoney(unitValue / K)} per unit (between ${formatMoney((unitValue * (1 - cfg.marketBandPct / 100)) / K)} and ${formatMoney((unitValue * (1 + cfg.marketBandPct / 100)) / K)}).` };
    }
    const id = newId();
    await transact([
      op.create("listings", id, { seller_id: user.id, investment_id: investmentId, property_id: inv.property_id, units, initial_units: units, unit_price: priceKobo, status: "open", created_at: nowIso() }),
      auditOp({ actor: user, action: `listed ${units} units for sale at ${formatMoney(priceKobo / K)} each`, target: id, ip: await clientIp() }),
    ]);
    refresh();
    return { success: `Listed ${units.toLocaleString("en-US")} unit${units > 1 ? "s" : ""} at ${formatMoney(price)} each. Other members can buy them now.` };
  });
}

/** Take your listing down. The units go back to being free. */
export async function cancelListing(listingId: string): Promise<MarketState> {
  const user = await requireUser();
  return withLock(`listing:${listingId}`, async (): Promise<MarketState> => {
    const l = await get<Listing>("listings", listingId);
    if (!l || l.seller_id !== user.id) return { error: "That listing wasn't found." };
    if (l.status !== "open") return { error: "That listing is already closed." };
    await transact([op.update("listings", listingId, { status: "cancelled", cancel_reason: "Cancelled by the seller" }), auditOp({ actor: user, action: `cancelled their listing of ${l.units} units`, target: listingId, ip: await clientIp() })]);
    refresh();
    return { success: "Listing removed." };
  });
}

/** An admin can take any listing down (for example a mistake or a dispute). A reason is required. */
export async function adminCancelListing(listingId: string, _prev: MarketState, form: FormData): Promise<MarketState> {
  const admin = await requireAdmin("investments.manage");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Say why (5–300 characters). It's stored in the audit log." };
  return withLock(`listing:${listingId}`, async (): Promise<MarketState> => {
    const l = await get<Listing>("listings", listingId);
    if (!l) return { error: "That listing wasn't found." };
    if (l.status !== "open") return { error: "That listing is already closed." };
    await transact([
      op.update("listings", listingId, { status: "cancelled", cancel_reason: reason }),
      op.create("notifications", newId(), { user_id: l.seller_id, title: "Your listing was removed", body: `Your listing of ${l.units} units was removed by the Wealthora team. Reason: ${reason}`, read_at: null, created_at: nowIso() }),
      auditOp({ actor: admin, action: `removed a listing of ${l.units} units`, target: listingId, reason, ip: await clientIp() }),
    ]);
    refresh();
    return { success: "Listing removed and the seller was told." };
  });
}

/**
 * Buy units from a listing. Everything happens in ONE database transaction, so the platform never "holds" a half-finished
 * trade: the buyer is charged, the seller is paid (minus the fee), the units move to the buyer and the listing shrinks, or
 * nothing happens at all. Locks (listing, then the seller's holding, then the buyer's wallet) stop two buyers taking the
 * same units or one buyer spending the same money twice.
 */
export async function buyListing(listingId: string, _prev: MarketState, form: FormData): Promise<MarketState> {
  const user = await requireUser();
  const cfg = await getSettings();
  if (!cfg.marketEnabled) return { error: "The market is closed right now." };
  const units = Number(String(form.get("units") ?? "").replace(/,/g, "").trim());
  if (!Number.isInteger(units) || units < 1) return { error: "Enter how many whole units you want." };
  if (form.get("ack") !== "on") return { error: "Please confirm you want to buy these units." };
  if ((await kycOf(user.id)).status !== "verified") return { error: "Buying unlocks once your identity is verified." };
  const ip = await clientIp();

  const first = await get<Listing>("listings", listingId);
  if (!first) return { error: "That listing wasn't found." };

  return withLock(`listing:${listingId}`, () =>
    withLock(`inv:${first.investment_id}`, () =>
      withLock(`funding:${user.id}`, async (): Promise<MarketState> => {
        const l = await get<Listing>("listings", listingId);
        if (!l || l.status !== "open") return { error: "This listing is no longer available." };
        if (l.seller_id === user.id) return { error: "You can't buy your own units." };
        if (units > l.units) return { error: l.units > 0 ? `Only ${l.units.toLocaleString("en-US")} units are left in this listing.` : "This listing is sold out." };
        const inv = await get<Inv>("investments", l.investment_id);
        if (!inv || inv.status !== "active" || inv.units < l.units) return { error: "The seller's holding changed, so this listing can't be completed." };
        const unitValue = inv.current_value / inv.units;
        if (!bandOk(l.unit_price, unitValue, cfg.marketBandPct)) return { error: "The value of these units changed, so the seller's price is no longer in the allowed range. Ask them to relist." };

        const gross = units * l.unit_price;
        const fee = Math.round((gross * cfg.marketFeePct) / 100);
        const net = gross - fee;
        if ((await fundingBalance(user.id)) < gross) return { error: `You need ${formatMoney(gross / K)} in your Funding wallet. Add funds first.` };

        const remaining = inv.units - units;
        const sellerAmount = Math.round((inv.amount * remaining) / inv.units);
        const sellerValue = Math.round((inv.current_value * remaining) / inv.units);
        const buyerValue = Math.round((inv.current_value * units) / inv.units);
        const code = randomBytes(3).toString("hex").toUpperCase();
        const now = nowIso();
        const prop = await get<{ name: string }>("properties", l.property_id).catch(() => null);
        const name = prop?.name ?? "a property";
        const u = `${units.toLocaleString("en-US")} unit${units > 1 ? "s" : ""}`;
        const buyerTotal = (await portfolioTotal(user.id)) + buyerValue;
        const sellerTotal = (await portfolioTotal(l.seller_id)) - (inv.current_value - sellerValue);

        await transact([
          await snapshotOp(user.id, buyerTotal),
          await snapshotOp(l.seller_id, sellerTotal),
          op.create("ledger_entries", newId(), { user_id: user.id, wallet: "funding", amount: -gross, kind: "market_buy", status: "completed", ref: `MKT-${code}`, description: `Bought ${u} of ${name} from a member`, provider: null, created_at: now }),
          op.create("ledger_entries", newId(), { user_id: l.seller_id, wallet: "funding", amount: net, kind: "market_sale", status: "completed", ref: `MKS-${code}`, description: `Sold ${u} of ${name}${fee ? ` (fee ${formatMoney(fee / K)})` : ""}`, provider: null, created_at: now }),
          op.update("investments", l.investment_id, remaining === 0 ? { units: 0, amount: 0, current_value: 0, status: "closed" } : { units: remaining, amount: sellerAmount, current_value: sellerValue }),
          op.create("investments", newId(), { user_id: user.id, property_id: l.property_id, units, amount: gross, current_value: buyerValue, status: "active", created_at: now }),
          op.update("listings", listingId, { units: l.units - units, status: l.units - units === 0 ? "sold" : "open" }),
          op.create("market_trades", newId(), { listing_id: listingId, buyer_id: user.id, seller_id: l.seller_id, property_id: l.property_id, units, unit_price: l.unit_price, gross, fee, ref: `MKT-${code}`, created_at: now }),
          op.create("notifications", newId(), { user_id: user.id, title: "Purchase complete", body: `You bought ${u} of ${name} for ${formatMoney(gross / K)}. Reference MKT-${code}.`, read_at: null, created_at: now }),
          op.create("notifications", newId(), { user_id: l.seller_id, title: "Your units were sold", body: `${u} of ${name} sold for ${formatMoney(gross / K)}${fee ? `. After the ${formatMoney(fee / K)} fee, ${formatMoney(net / K)}` : ", paid"} into your Funding wallet. Reference MKS-${code}.`, read_at: null, created_at: now }),
          auditOp({ actor: user, action: `bought ${u} of ${name} from another member for ${formatMoney(gross / K)} (fee ${formatMoney(fee / K)}) · MKT-${code}`, target: `MKT-${code}`, ip }),
        ]);
        refresh();
        return { success: `Done. You now hold ${u} more of ${name} (${formatMoney(gross / K)}, reference MKT-${code}).` };
      }),
    ),
  );
}
