import type { MetadataRoute } from "next";
import { site } from "@/lib/site";
import { matchPath, publicMatches } from "@/server/matchpages";
import { COMPETITIONS } from "@/server/scores";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const pages = [
    { path: "", priority: 1, changeFrequency: "weekly" as const },
    { path: "/tips", priority: 0.9, changeFrequency: "daily" as const },
    { path: "/football", priority: 0.9, changeFrequency: "hourly" as const },
    { path: "/football/news", priority: 0.7, changeFrequency: "daily" as const },
    ...COMPETITIONS.slice(0, 10).map((c) => ({ path: `/football/${c.code.toLowerCase()}`, priority: 0.7, changeFrequency: "daily" as const })),
    { path: "/matches", priority: 0.9, changeFrequency: "hourly" as const },
    { path: "/markets", priority: 0.9, changeFrequency: "hourly" as const },
    { path: "/events", priority: 0.7, changeFrequency: "daily" as const },
    { path: "/proof", priority: 0.7, changeFrequency: "daily" as const },
    { path: "/battle", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/app", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/ambassador", priority: 0.7, changeFrequency: "monthly" as const },
    { path: "/developers", priority: 0.6, changeFrequency: "monthly" as const },
    { path: "/partners", priority: 0.5, changeFrequency: "monthly" as const },
    { path: "/sign-up", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/help", priority: 0.6, changeFrequency: "monthly" as const },
    { path: "/sign-in", priority: 0.5, changeFrequency: "monthly" as const },
    { path: "/forgot-password", priority: 0.2, changeFrequency: "yearly" as const },
    ...["terms", "privacy", "responsible-gambling", "risk-disclosure", "kyc-policy"].map((s) => ({ path: `/legal/${s}`, priority: 0.3, changeFrequency: "yearly" as const })),
  ];
  // Every match page from yesterday to three days ahead, so search engines find "Team A vs Team B prediction" pages.
  const matches = await publicMatches(Date.now(), 1, 3).catch(() => []);
  return [
    ...pages.map((p) => ({ url: `${site.url}${p.path}`, lastModified: now, changeFrequency: p.changeFrequency, priority: p.priority })),
    ...matches.slice(0, 1000).map((m) => ({ url: `${site.url}${matchPath(m)}`, lastModified: now, changeFrequency: "hourly" as const, priority: 0.6 })),
  ];
}
