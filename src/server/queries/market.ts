import "server-only";
import { formatDayLabel, type CurrencyCode } from "@/lib/format";
import type { MarketProperty, MyInvestment } from "@/lib/invest";
import { first, getMany, list, listAll, Q } from "../appwrite";

const K = 100;
type PRow = {
  $id: string; slug: string; name: string; location: string; type: string; status: string; total_units: number; units_sold: number | null; unit_price: number;
  minimum: number; currency: string | null; period_months: number; target_annual_bps: number; image_url: string | null;
};

export const toMarket = (p: PRow): MarketProperty => ({
  id: p.$id,
  slug: p.slug,
  name: p.name,
  location: p.location,
  type: p.type,
  status: p.status,
  currency: (p.currency ?? "NGN") as CurrencyCode,
  unitPrice: p.unit_price / K,
  minimum: p.minimum / K,
  totalUnits: p.total_units,
  unitsLeft: Math.max(0, p.total_units - (p.units_sold ?? 0)),
  fundedPct: p.total_units ? Math.floor(((p.units_sold ?? 0) / p.total_units) * 100) : 0,
  periodMonths: p.period_months,
  targetPct: p.target_annual_bps / 100,
  imageUrl: p.image_url ?? undefined,
});

/** Everything members can see: published listings, newest featured first. */
export async function listMarket(): Promise<MarketProperty[]> {
  const { rows } = await list<PRow>("properties", [Q.notEqual("status", "draft"), Q.asc("$sequence"), Q.limit(100)]);
  return rows.map(toMarket);
}

export async function getMarketProperty(slug: string): Promise<MarketProperty | null> {
  const row = await first<PRow>("properties", [Q.equal("slug", slug), Q.notEqual("status", "draft")]);
  return row ? toMarket(row) : null;
}

export async function myInvestments(userId: string): Promise<MyInvestment[]> {
  const rows = await listAll<{ property_id: string; units: number; amount: number; current_value: number; status: string; created_at: string }>("investments", [
    Q.equal("user_id", userId),
    Q.desc("created_at"),
  ]);
  const props = await getMany<PRow>("properties", [...new Set(rows.map((r) => r.property_id))]);
  const now = new Date();
  return rows.map((r) => {
    const p = props.get(r.property_id);
    return {
      id: r.$id,
      propertyName: p?.name ?? "Property",
      propertySlug: p?.slug ?? "",
      location: p?.location ?? "",
      units: r.units,
      amount: r.amount / K,
      value: r.current_value / K,
      status: r.status,
      periodMonths: p?.period_months ?? 0,
      date: formatDayLabel(r.created_at, now),
    };
  });
}
