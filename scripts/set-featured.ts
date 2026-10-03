/** One-off: point the three featured listings at the new photos and locations. */
import "./load-env.ts";
import { first, update, Q } from "../src/server/appwrite.ts";

const set: [string, { name: string; location: string; image_url: string }][] = [
  ["maitama-residences", { name: "Marylebone Residences", location: "Marylebone, London, UK", image_url: "/images/property-london.webp" }],
  ["lekki-waterfront-suites", { name: "Business Bay Waterfront Villas", location: "Business Bay, Dubai, UAE", image_url: "/images/property-dubai.webp" }],
  ["canary-wharf-offices", { name: "Çankaya Business Quarter", location: "Çankaya, Ankara, Türkiye", image_url: "/images/property-ankara.webp" }],
];
for (const [slug, data] of set) {
  const row = await first("properties", [Q.equal("slug", slug)]);
  if (!row) { console.log("missing", slug); continue; }
  await update("properties", row.$id, data);
  console.log("updated", slug);
}
