import "server-only";
import { formatMoney, type CurrencyCode } from "@/lib/format";
import { list, Q } from "../appwrite";

export type FeaturedProperty = {
  id: string;
  name: string;
  location: string;
  type: string;
  status: string;
  fundedPct: number;
  unitsLeft: number;
  minimum: string;
  periodMonths: number;
  imageUrl?: string;
};

const statusLabel: Record<string, string> = {
  opening_soon: "Opening soon",
  funding: "Funding",
  funded: "Funded",
  closed: "Closed",
  draft: "Draft",
};

/** Published, featured offerings for the landing page. */
export async function getFeaturedProperties(): Promise<FeaturedProperty[]> {
  const { rows } = await list<{
    slug: string; name: string; location: string; type: string; status: string; total_units: number; units_sold: number | null;
    minimum: number; currency: CurrencyCode | null; period_months: number; image_url: string | null;
  }>("properties", [Q.equal("featured", true), Q.notEqual("status", "draft"), Q.asc("$sequence"), Q.limit(3)]);

  return rows.map((p) => ({
    id: p.slug,
    name: p.name,
    location: p.location,
    type: p.type,
    status: statusLabel[p.status] ?? p.status,
    fundedPct: p.total_units ? Math.floor(((p.units_sold ?? 0) / p.total_units) * 100) : 0,
    unitsLeft: p.total_units - (p.units_sold ?? 0),
    minimum: formatMoney(p.minimum / 100, p.currency ?? "NGN"),
    periodMonths: p.period_months,
    imageUrl: p.image_url ?? undefined,
  }));
}
