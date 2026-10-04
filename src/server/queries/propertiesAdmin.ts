import "server-only";
import { count, get, list, Q } from "@/server/appwrite";
import { formatDateTime, type CurrencyCode } from "@/lib/format";
import type { PropertyAdminRow } from "@/lib/properties";

const K = 100;
type Row = {
  $id: string; slug: string; name: string; location: string; type: string; status: string; featured: boolean | null; total_units: number; units_sold: number | null;
  unit_price: number; minimum: number; currency: string | null; period_months: number; target_annual_bps: number; image_url: string | null;
};

const toAdminRow = (p: Row): PropertyAdminRow => ({
  id: p.$id,
  slug: p.slug,
  name: p.name,
  location: p.location,
  type: p.type,
  status: p.status,
  featured: Boolean(p.featured),
  totalUnits: p.total_units,
  unitsSold: p.units_sold ?? 0,
  unitPrice: p.unit_price / K,
  minimum: p.minimum / K,
  currency: (p.currency ?? "NGN") as CurrencyCode,
  periodMonths: p.period_months,
  targetPct: p.target_annual_bps / 100,
  imageUrl: p.image_url ?? "",
});

export async function listPropertiesAdmin(): Promise<PropertyAdminRow[]> {
  const { rows } = await list<Row>("properties", [Q.asc("$sequence"), Q.limit(100)]);
  return rows.map(toAdminRow);
}

export type ValuationHistory = { id: string; when: string; pct: number; reason: string; holdings: number; before: number; after: number; status: string };

export async function listValuations(propertyId: string): Promise<ValuationHistory[]> {
  const { rows } = await list<{ bps: number; reason: string; holdings: number; total_before: number; total_after: number | null; status: string; created_at: string }>("valuations", [
    Q.equal("property_id", propertyId), Q.desc("created_at"), Q.limit(20),
  ]);
  return rows.map((r) => ({
    id: r.$id, when: formatDateTime(r.created_at), pct: r.bps / 100, reason: r.reason, holdings: r.holdings, before: r.total_before / K, after: (r.total_after ?? 0) / K, status: r.status,
  }));
}

export async function getPropertyAdmin(id: string): Promise<(PropertyAdminRow & { investors: number }) | null> {
  const row = await get<Row>("properties", id).catch(() => null);
  if (!row) return null;
  const investors = await count("investments", [Q.equal("property_id", id)]).catch(() => 0);
  return { ...toAdminRow(row), investors };
}
