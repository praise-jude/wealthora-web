/**
 * First-time setup of a REAL (empty) database: the company crypto wallets and the sample property listings.
 * No demo members, no demo money. Safe to re-run: anything already there is left alone.
 *
 *   npm run db:setup && npm run bootstrap-production
 *   ADMIN_PASSWORD='a-long-password' npm run create-admin -- you@company.com "Your Name"
 */
import "./load-env.ts";
import { count, create, first, newId, nowIso, Q } from "../src/server/appwrite.ts";
import { DEFAULT_ADDRESSES, validAddress, type AssetId } from "../src/lib/crypto.ts";

const K = 100;
const now = nowIso();

for (const [asset, address] of Object.entries(DEFAULT_ADDRESSES) as [AssetId, string][]) {
  if (!validAddress(asset, address)) throw new Error(`${asset} address failed its checksum: ${address}`);
  if (await first("crypto_wallets", [Q.equal("asset", asset), Q.equal("address", address)])) {
    console.log(`wallet already present: ${asset}`);
    continue;
  }
  await create("crypto_wallets", newId(), { asset, address, label: "Company wallet", status: "active", created_by: null, created_at: now });
  console.log(`wallet added: ${asset} ${address}`);
}

const listings = [
  { slug: "maitama-residences", name: "Marylebone Residences", location: "Marylebone, London, UK", type: "Residential", status: "funding", total: 1288, price: 25_000, min: 250_000, cur: "NGN", months: 24, bps: 1200, img: "/images/property-london.webp" },
  { slug: "lekki-waterfront-suites", name: "Business Bay Waterfront Villas", location: "Business Bay, Dubai, UAE", type: "Short-let", status: "funding", total: 2000, price: 10_000, min: 100_000, cur: "NGN", months: 36, bps: 1500, img: "/images/property-dubai.webp" },
  { slug: "canary-wharf-offices", name: "Çankaya Business Quarter", location: "Çankaya, Ankara, Türkiye", type: "Commercial", status: "opening_soon", total: 2000, price: 500, min: 500, cur: "USD", months: 60, bps: 800, img: "/images/property-ankara.webp" },
];
if ((await count("properties")) === 0) {
  for (const p of listings) {
    await create("properties", newId(), {
      slug: p.slug, name: p.name, location: p.location, type: p.type, status: p.status, total_units: p.total, units_sold: 0, unit_price: p.price * K, minimum: p.min * K,
      currency: p.cur, period_months: p.months, target_annual_bps: p.bps, image_url: p.img, featured: true, created_at: now,
    });
    console.log(`listing added: ${p.name}`);
  }
} else console.log("properties already exist, left alone");
console.log("Done.");
process.exit(0);
