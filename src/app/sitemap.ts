import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const pages = [
    { path: "", priority: 1, changeFrequency: "weekly" as const },
    { path: "/tips", priority: 0.9, changeFrequency: "daily" as const },
    { path: "/sign-up", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/help", priority: 0.6, changeFrequency: "monthly" as const },
    { path: "/sign-in", priority: 0.5, changeFrequency: "monthly" as const },
    { path: "/forgot-password", priority: 0.2, changeFrequency: "yearly" as const },
    ...["terms", "privacy", "responsible-gambling", "risk-disclosure", "kyc-policy"].map((s) => ({ path: `/legal/${s}`, priority: 0.3, changeFrequency: "yearly" as const })),
  ];
  return pages.map((p) => ({ url: `${site.url}${p.path}`, lastModified: now, changeFrequency: p.changeFrequency, priority: p.priority }));
}
