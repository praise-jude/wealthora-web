import type { MetadataRoute } from "next";
import { isStaging, site } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  // The staging copy must never appear in search results.
  if (isStaging) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/api/"] }],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
