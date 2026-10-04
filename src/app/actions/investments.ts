"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { count, get, newId, nowIso, op, Q, transact, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";
import { portfolioTotal, snapshotOp } from "@/server/portfolio";
import { getSettings } from "@/server/settings";

export type InvestmentAdminState = { error?: string; success?: string } | undefined;
const K = 100;

type Inv = { user_id: string; property_id: string; units: number; amount: number; current_value: number; status: string };

const parseNaira = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/,/g, "").trim());
const reasonOf = (form: FormData) => String(form.get("reason") ?? "").trim();
const REASON_ERR = "Say why (5–300 characters). It's stored in the audit log.";

/** Revalue one holding. This changes what the member sees as their investment value and portfolio chart. */
export async function setInvestmentValue(id: string, _prev: InvestmentAdminState, form: FormData): Promise<InvestmentAdminState> {
  const admin = await requireAdmin("investments.manage");
  const reason = reasonOf(form);
  if (reason.length < 5 || reason.length > 300) return { error: REASON_ERR };
  const naira = parseNaira(form.get("value"));
  if (!Number.isFinite(naira) || naira < 0) return { error: "Enter the new value in naira." };

  return withLock(`inv:${id}`, async (): Promise<InvestmentAdminState> => {
    const inv = await get<Inv>("investments", id).catch(() => null);
    if (!inv) return { error: "That holding no longer exists." };
    if (inv.status !== "active") return { error: "Only active holdings can be revalued." };
    const kobo = Math.round(naira * K);
    if (kobo > inv.amount * 20) return { error: "That is more than 20 times what the member paid. Check the amount." };
    const total = (await portfolioTotal(inv.user_id)) - inv.current_value + kobo;
    await transact([
      await snapshotOp(inv.user_id, total),
      op.update("investments", id, { current_value: kobo }),
      auditOp({ actor: admin, action: `revalued holding ${id.slice(0, 8)} · ${formatMoney(inv.current_value / K)} → ${formatMoney(naira)}`, target: id, reason, ip: await clientIp() }),
    ]);
    revalidatePath("/admin/investments");
    return { success: "Value updated." };
  });
}

/**
 * Pay out and close a holding: the amount is credited to the member's Funding wallet. Payouts above the second-approver
 * threshold can only be made by a super admin. One atomic transaction; a deterministic ledger id means a double click can't pay twice.
 */
export async function settleInvestment(id: string, _prev: InvestmentAdminState, form: FormData): Promise<InvestmentAdminState> {
  const admin = await requireAdmin("investments.manage");
  const reason = reasonOf(form);
  if (reason.length < 5 || reason.length > 300) return { error: REASON_ERR };
  const naira = parseNaira(form.get("payout"));
  if (!Number.isFinite(naira) || naira < 0) return { error: "Enter the payout in naira (0 if nothing is paid out)." };
  const kobo = Math.round(naira * K);
  const cfg = await getSettings();
  if (naira > cfg.withdrawalThreshold && admin.role !== "super_admin") return { error: `Payouts above ${formatMoney(cfg.withdrawalThreshold)} need a super admin.` };

  return withLock(`inv:${id}`, async (): Promise<InvestmentAdminState> => {
    const inv = await get<Inv>("investments", id).catch(() => null);
    if (!inv) return { error: "That holding no longer exists." };
    if (inv.status !== "active") return { error: "This holding is already settled." };
    if ((await count("listings", [Q.equal("investment_id", id), Q.equal("status", "open")])) > 0) return { error: "This holding has units listed for sale on the Market. Take the listing down first." };
    if (kobo > inv.amount * 20) return { error: "That is more than 20 times what the member paid. Check the amount." };
    const prop = await get<{ name: string }>("properties", inv.property_id).catch(() => null);
    const now = nowIso();
    const ref = `PAY-${randomBytes(3).toString("hex").toUpperCase()}`;
    const total = (await portfolioTotal(inv.user_id)) - inv.current_value;
    const ops = [
      await snapshotOp(inv.user_id, total),
      op.update("investments", id, { status: "closed", current_value: 0 }),
      ...(kobo > 0
        ? [
            op.create("ledger_entries", `ip${id}`.slice(0, 36), {
              user_id: inv.user_id, wallet: "funding", amount: kobo, kind: "investment_payout", status: "completed", ref,
              description: `Payout from ${prop?.name ?? "property"}`, provider: null, created_at: now,
            }),
          ]
        : []),
      op.create("notifications", newId(), {
        user_id: inv.user_id, title: "Investment settled",
        body: kobo > 0 ? `${formatMoney(naira)} from ${prop?.name ?? "your property"} was paid into your Funding wallet (${ref}).` : `Your holding in ${prop?.name ?? "the property"} was closed without a payout.`,
        read_at: null, created_at: now,
      }),
      auditOp({ actor: admin, action: `settled holding ${id.slice(0, 8)} (${prop?.name ?? "property"}) · paid out ${formatMoney(naira)} of ${formatMoney(inv.amount / K)} invested`, target: id, reason, ip: await clientIp() }),
    ];
    await transact(ops);
    revalidatePath("/admin/investments");
    return { success: kobo > 0 ? `Paid ${formatMoney(naira)} to the member and closed the holding.` : "Closed the holding with no payout." };
  });
}
