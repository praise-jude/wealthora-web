"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { PROPERTY_CURRENCIES, PROPERTY_STATUSES, PROPERTY_TYPES } from "@/lib/properties";
import { first, get, isConflict, newId, nowIso, op, Q, transact } from "@/server/appwrite";
import { auditOp } from "@/server/audit";
import { clientIp, requireAdmin } from "@/server/auth";

export type PropertyState = { error?: string; success?: string } | undefined;
const K = 100;

const num = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/,/g, "").trim());
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70);
const imageOk = (u: string) => u === "" || /^\/images\/[A-Za-z0-9._-]+$/.test(u) || /^\/media\/[a-f0-9]{20}$/.test(u) || /^https:\/\/\S+$/.test(u);

type Parsed = {
  name: string; location: string; type: string; status: string; currency: string; total_units: number; unit_price: number; minimum: number;
  period_months: number; target_annual_bps: number; image_url: string | null; featured: boolean;
};

function parse(form: FormData, unitsSold: number): Parsed | { error: string } {
  const name = String(form.get("name") ?? "").trim();
  const location = String(form.get("location") ?? "").trim();
  const type = String(form.get("type") ?? "");
  const status = String(form.get("status") ?? "");
  const currency = String(form.get("currency") ?? "");
  const image = String(form.get("imageUrl") ?? "").trim();
  if (name.length < 3 || name.length > 120) return { error: "Name must be 3–120 characters." };
  if (location.length < 2 || location.length > 100) return { error: "Location must be 2–100 characters, for example “Marylebone, London, UK”." };
  if (!(PROPERTY_TYPES as readonly string[]).includes(type)) return { error: "Choose a property type." };
  if (!PROPERTY_STATUSES.some(([v]) => v === status)) return { error: "Choose a status." };
  if (!(PROPERTY_CURRENCIES as string[]).includes(currency)) return { error: "Choose a currency." };
  const totalUnits = num(form.get("totalUnits"));
  const unitPrice = num(form.get("unitPrice"));
  const minimum = num(form.get("minimum"));
  const months = num(form.get("periodMonths"));
  const pct = num(form.get("targetPct"));
  if (!Number.isInteger(totalUnits) || totalUnits < 1 || totalUnits > 1_000_000) return { error: "Total units must be a whole number from 1 to 1,000,000." };
  if (totalUnits < unitsSold) return { error: `Total units can't be below the ${unitsSold.toLocaleString("en-US")} already sold.` };
  if (!(unitPrice > 0) || unitPrice > 1_000_000_000) return { error: "Enter a price per unit above zero." };
  if (!(minimum >= unitPrice) || minimum > 1_000_000_000) return { error: "The minimum investment can't be lower than one unit's price." };
  if (!Number.isInteger(months) || months < 1 || months > 120) return { error: "Period must be 1–120 months." };
  if (!(pct >= 0) || pct > 50) return { error: "Target return must be between 0% and 50%. It is a projection, not a promise." };
  if (!imageOk(image)) return { error: "Photo must be an uploaded photo, one of the bundled photos or an https:// link." };
  return {
    name, location, type, status, currency, total_units: totalUnits, unit_price: Math.round(unitPrice * K), minimum: Math.round(minimum * K),
    period_months: months, target_annual_bps: Math.round(pct * 100), image_url: image || null, featured: form.get("featured") === "on",
  };
}

const refresh = () => {
  revalidatePath("/admin/properties");
  revalidatePath("/");
  revalidatePath("/dashboard/explore");
};

/** Create a listing. Investment admins and super admins only; written to the audit log. */
export async function createProperty(_prev: PropertyState, form: FormData): Promise<PropertyState> {
  const admin = await requireAdmin("properties.manage");
  const p = parse(form, 0);
  if ("error" in p) return p;
  const slug = slugify(String(form.get("slug") || p.name));
  if (slug.length < 3) return { error: "Give the listing a name so a web address can be made from it." };
  if (await first("properties", [Q.equal("slug", slug)])) return { error: `A listing with the address “${slug}” already exists. Change the name or address.` };
  const id = newId();
  try {
    await transact([
      op.create("properties", id, { slug, ...p, units_sold: 0, created_at: nowIso() }),
      auditOp({ actor: admin, action: `created property ${p.name} (${slug}) · ${p.status}`, target: id, ip: await clientIp() }),
    ]);
  } catch (e) {
    if (isConflict(e)) return { error: "That listing address was just taken. Try again." };
    throw e;
  }
  refresh();
  redirect(`/admin/properties/${id}`);
}

/** Edit a listing. A reason is required and the old → new values go into the audit log. */
export async function updateProperty(id: string, _prev: PropertyState, form: FormData): Promise<PropertyState> {
  const admin = await requireAdmin("properties.manage");
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length < 5 || reason.length > 300) return { error: "Say why you're changing this listing (5–300 characters). It's stored in the audit log." };
  const cur = await get<Record<string, unknown> & { units_sold: number | null; name: string }>("properties", id).catch(() => null);
  if (!cur) return { error: "That listing no longer exists." };
  const p = parse(form, cur.units_sold ?? 0);
  if ("error" in p) return p;

  const labels: Record<string, string> = {
    name: "name", location: "location", type: "type", status: "status", currency: "currency", total_units: "units", unit_price: "unit price",
    minimum: "minimum", period_months: "period", target_annual_bps: "target", image_url: "photo", featured: "featured",
  };
  const changed = (Object.keys(p) as (keyof Parsed)[]).filter((k) => (cur[k] ?? (k === "featured" ? false : null)) !== p[k]);
  if (changed.length === 0) return { success: "Nothing changed." };
  const fmt = (k: string, v: unknown) => (k === "unit_price" || k === "minimum" ? String(Number(v) / K) : k === "target_annual_bps" ? `${Number(v) / 100}%` : String(v ?? "none"));
  await transact([
    op.update("properties", id, p),
    auditOp({
      actor: admin,
      action: `edited property ${cur.name}: ${changed.map((k) => `${labels[k]} ${fmt(k, cur[k])} → ${fmt(k, p[k])}`).join("; ").slice(0, 800)}`,
      target: id,
      reason,
      ip: await clientIp(),
    }),
  ]);
  refresh();
  revalidatePath(`/admin/properties/${id}`);
  return { success: "Saved. The website shows the change right away." };
}

/** One-click publish / hide / feature from the list. */
export async function quickSetProperty(id: string, change: "publish" | "hide" | "feature" | "unfeature"): Promise<PropertyState> {
  const admin = await requireAdmin("properties.manage");
  const cur = await get<{ name: string; status: string; featured: boolean | null }>("properties", id).catch(() => null);
  if (!cur) return { error: "That listing no longer exists." };
  if (change === "feature" && cur.status === "draft") return { error: "Publish the listing before featuring it." };
  const patch = change === "publish" ? { status: cur.status === "draft" ? "funding" : cur.status } : change === "hide" ? { status: "draft", featured: false } : { featured: change === "feature" };
  await transact([
    op.update("properties", id, patch),
    auditOp({ actor: admin, action: `${change} property ${cur.name}`, target: id, ip: await clientIp() }),
  ]);
  refresh();
  return { success: "Done." };
}
