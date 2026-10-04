"use server";

import { revalidatePath } from "next/cache";
import { formatMoney } from "@/lib/format";
import { get, listAll, newId, nowIso, op, Q, transact, update, create, withLock } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin, type SessionUser } from "@/server/auth";
import { portfolioTotal, snapshotOp } from "@/server/portfolio";

export type ValuationState = { error?: string; success?: string; preview?: { holdings: number; investors: number; before: number; after: number; pct: number } } | undefined;
const K = 100;
const MAX_PCT = 25;
const CHUNK = 40;

type Hold = { user_id: string; current_value: number; valuation_id?: string | null };

function parsePct(raw: FormDataEntryValue | null): number | string {
  const n = Number(String(raw ?? "").replace(/[%,\s+]/g, "").replace(/^−/, "-"));
  if (!Number.isFinite(n) || n === 0) return "Enter the revaluation as a percentage, for example 2.5 or -1.2.";
  if (Math.abs(n) > MAX_PCT) return `A single revaluation can move values by at most ${MAX_PCT}% either way.`;
  return Math.round(n * 100) / 100;
}

async function holdingsOf(propertyId: string) {
  return listAll<Hold>("investments", [Q.equal("property_id", propertyId), Q.equal("status", "active"), Q.select(["user_id", "current_value", "valuation_id"])]);
}

/** Shows exactly what a revaluation would do, without changing anything. */
export async function previewValuation(propertyId: string, _prev: ValuationState, form: FormData): Promise<ValuationState> {
  await requireAdmin("investments.manage");
  const pct = parsePct(form.get("pct"));
  if (typeof pct === "string") return { error: pct };
  const hs = await holdingsOf(propertyId);
  if (hs.length === 0) return { error: "No member holds this property yet, so there is nothing to revalue." };
  const before = hs.reduce((s, h) => s + h.current_value, 0);
  const after = hs.reduce((s, h) => s + Math.round(h.current_value * (1 + pct / 100)), 0);
  return { preview: { holdings: hs.length, investors: new Set(hs.map((h) => h.user_id)).size, before: before / K, after: after / K, pct } };
}

/**
 * Apply a revaluation to every active holding of one property. Needs a reason (the appraisal or basis), is capped, goes to the
 * audit log, and tells each member. Large moves need a super admin. It runs in small atomic batches and each holding is stamped with
 * the valuation id, so if anything stops half way, "Resume" finishes only the holdings that are left (nothing is applied twice).
 */
export async function startValuation(propertyId: string, _prev: ValuationState, form: FormData): Promise<ValuationState> {
  const admin = await requireAdmin("investments.manage");
  const pct = parsePct(form.get("pct"));
  if (typeof pct === "string") return { error: pct };
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 10 || reason.length > 300) return { error: "Describe the basis for this valuation, for example the appraisal and its date (10–300 characters)." };
  if (form.get("confirm") !== "on") return { error: "Tick the box to confirm you want to apply this to every holding." };
  if (Math.abs(pct) > 10 && admin.role !== "super_admin") return { error: "Revaluations above 10% either way need a super admin." };
  const prop = await get<{ name: string }>("properties", propertyId).catch(() => null);
  if (!prop) return { error: "That property no longer exists." };

  return withLock(`val:${propertyId}`, async (): Promise<ValuationState> => {
    const open = await listAll<{ status: string }>("valuations", [Q.equal("property_id", propertyId), Q.equal("status", "applying"), Q.select(["status"])]);
    if (open.length) return { error: "An earlier revaluation for this property didn't finish. Resume it from the history below first." };
    const hs = await holdingsOf(propertyId);
    if (hs.length === 0) return { error: "No member holds this property yet, so there is nothing to revalue." };
    const id = newId();
    await create("valuations", id, {
      property_id: propertyId, bps: Math.round(pct * 100), reason, applied_by: admin.id, status: "applying", holdings: hs.length,
      total_before: hs.reduce((s, h) => s + h.current_value, 0), total_after: 0, created_at: nowIso(),
    });
    return finish(admin, id, propertyId, prop.name);
  });
}

/** Finish a revaluation that stopped part-way. Safe to press more than once. */
export async function resumeValuation(valuationId: string): Promise<ValuationState> {
  const admin = await requireAdmin("investments.manage");
  const v = await get<{ property_id: string; status: string }>("valuations", valuationId).catch(() => null);
  if (!v) return { error: "That revaluation wasn't found." };
  if (v.status === "done") return { success: "That revaluation is already complete." };
  const prop = await get<{ name: string }>("properties", v.property_id).catch(() => null);
  return withLock(`val:${v.property_id}`, () => finish(admin, valuationId, v.property_id, prop?.name ?? "property"));
}

async function finish(admin: SessionUser, valId: string, propertyId: string, propertyName: string): Promise<ValuationState> {
  const v = await get<{ bps: number; reason: string; holdings: number }>("valuations", valId);
  if (!v) return { error: "That revaluation wasn't found." };
  const factor = 1 + v.bps / 10_000;
  const sign = v.bps > 0 ? "+" : "";
  const label = `${sign}${(v.bps / 100).toFixed(2)}%`;
  try {
    const hs = (await listAll<Hold>("investments", [Q.equal("property_id", propertyId), Q.equal("status", "active"), Q.select(["user_id", "current_value", "valuation_id"])])).filter((h) => h.valuation_id !== valId);
    const now = nowIso();
    for (let i = 0; i < hs.length; i += CHUNK) {
      const ops = hs.slice(i, i + CHUNK).flatMap((h) => [
        op.update("investments", h.$id, { current_value: Math.max(0, Math.round(h.current_value * factor)), valuation_id: valId }),
        op.create("notifications", newId(), {
          user_id: h.user_id, title: "Your investment was revalued",
          body: `${propertyName} was revalued ${label}. Basis: ${v.reason.slice(0, 180)}. See Investments for your updated value.`, read_at: null, created_at: now,
        }),
      ]);
      await transact(ops);
    }
    // Refresh each affected member's performance chart point for today.
    const all = await holdingsOf(propertyId);
    const users = [...new Set(all.map((h) => h.user_id))];
    for (let i = 0; i < users.length; i += 30) {
      const ops = await Promise.all(users.slice(i, i + 30).map(async (u) => snapshotOp(u, await portfolioTotal(u))));
      await transact(ops);
    }
    const after = all.reduce((s, h) => s + h.current_value, 0);
    await update("valuations", valId, { status: "done", total_after: after });
    await transact([
      auditOp({ actor: admin, action: `revalued ${propertyName} by ${label} · ${all.length} holdings · ${formatMoney(after / K)} total now`, target: valId, reason: v.reason, ip: await clientIp() }, `va${valId}`),
    ]);
    revalidatePath(`/admin/properties/${propertyId}`);
    revalidatePath("/admin/investments");
    revalidatePath("/dashboard", "layout");
    return { success: `Revalued ${all.length} holding${all.length === 1 ? "" : "s"} by ${label}. Each member was notified.` };
  } catch (e) {
    console.error("[valuation] stopped part-way", e);
    return { error: "The revaluation stopped part-way. Nothing is applied twice: press Resume in the history below to finish it." };
  }
}
