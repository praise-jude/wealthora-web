"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { fxRate } from "@/lib/invest";
import { first, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireUser } from "@/server/auth";
import { portfolioTotal, snapshotOp } from "@/server/portfolio";
import { fundingBalance, kycOf } from "@/server/queries/dashboard";
import { getSettings } from "@/server/settings";

export type InvestState = { error?: string; success?: string } | undefined;
const K = 100;

type PRow = { name: string; status: string; total_units: number; units_sold: number | null; unit_price: number; minimum: number; currency: string | null; period_months: number };

/**
 * Buy units of a listing from the Funding wallet. One atomic transaction writes the ledger debit, the investment, the
 * updated units sold, a notification and the audit entry, so a crash can never leave money taken without units (or the reverse).
 * Locks: property first, then the member's funding wallet (the same lock withdrawals use), so two buyers can't oversell a
 * listing and one member can't spend the same balance twice.
 */
export async function buyUnits(slug: string, _prev: InvestState, form: FormData): Promise<InvestState> {
  const user = await requireUser();
  const units = Number(String(form.get("units") ?? "").replace(/,/g, "").trim());
  if (!Number.isInteger(units) || units < 1) return { error: "Enter how many whole units you want." };
  if (form.get("ack") !== "on") return { error: "Please confirm that you understand the risks before investing." };

  const kyc = await kycOf(user.id);
  if (kyc.status !== "verified") return { error: "Investing unlocks once your KYC is verified." };

  const found = await first<PRow>("properties", [Q.equal("slug", slug), Q.notEqual("status", "draft")]);
  if (!found) return { error: "This property isn't available." };
  const propertyId = found.$id;
  const ip = await clientIp();
  const settings = await getSettings();

  return withLock(`invest:${propertyId}`, () =>
    withLock(`funding:${user.id}`, async (): Promise<InvestState> => {
      const p = await first<PRow>("properties", [Q.equal("slug", slug)]);
      if (!p || p.status === "draft") return { error: "This property isn't available." };
      if (p.status !== "funding") return { error: p.status === "opening_soon" ? "Funding for this property hasn't opened yet." : "This property is no longer open for funding." };
      const left = p.total_units - (p.units_sold ?? 0);
      if (units > left) return { error: left > 0 ? `Only ${left.toLocaleString("en-US")} units are left.` : "This property is fully funded." };

      const currency = (p.currency ?? "NGN") as CurrencyCode;
      const costMinor = units * p.unit_price;
      if (costMinor < p.minimum) return { error: `The minimum investment is ${formatMoney(p.minimum / K, currency)}.` };
      const rate = fxRate(currency, settings);
      const costKobo = Math.round(costMinor * rate);
      if ((await fundingBalance(user.id)) < costKobo) return { error: `You need ${formatMoney(costKobo / K)} in your Funding wallet. Add funds first.` };

      const now = nowIso();
      const code = randomBytes(3).toString("hex").toUpperCase();
      const filled = (p.units_sold ?? 0) + units >= p.total_units;
      const paid = formatMoney(costKobo / K);
      const priceNote = currency === "NGN" ? "" : ` (${formatMoney(costMinor / K, currency)} at ₦${rate.toLocaleString("en-US")} per ${currency})`;
      const snapshot = await snapshotOp(user.id, (await portfolioTotal(user.id)) + costKobo);
      await transact([
        snapshot,
        op.create("ledger_entries", newId(), {
          user_id: user.id, wallet: "funding", amount: -costKobo, kind: "investment", status: "completed", ref: `INV-${code}`,
          description: `${units.toLocaleString("en-US")} unit${units > 1 ? "s" : ""} of ${p.name}${priceNote}`, provider: null, created_at: now,
        }),
        op.create("investments", newId(), { user_id: user.id, property_id: propertyId, units, amount: costKobo, current_value: costKobo, status: "active", created_at: now }),
        op.update("properties", propertyId, { units_sold: (p.units_sold ?? 0) + units, ...(filled ? { status: "funded" } : {}) }),
        op.create("notifications", newId(), {
          user_id: user.id, title: "Investment confirmed", body: `${units.toLocaleString("en-US")} unit${units > 1 ? "s" : ""} of ${p.name} for ${paid}. Reference INV-${code}.`, read_at: null, created_at: now,
        }),
        auditOp({ actor: user, action: `invested ${paid} in ${p.name} · ${units} units · INV-${code}`, target: `INV-${code}`, ip }),
      ]);
      revalidatePath("/dashboard", "layout");
      revalidatePath("/dashboard/explore");
      return { success: `Done. You now hold ${units.toLocaleString("en-US")} unit${units > 1 ? "s" : ""} of ${p.name} (${paid}, reference INV-${code}).` };
    }),
  );
}
