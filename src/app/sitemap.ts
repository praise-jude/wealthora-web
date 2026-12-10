import type { MetadataRoute } from "next";
import { site } from "@/lib/site";
import { lagosDay, matchPath, matchPreview, publicMatches, RESULT_DAYS } from "@/server/matchpages";

export const revalidate = 3600;

/** Run `fn` over `items`, `n` at a time. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]!);
    }
  }));
  return out;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fixed pages carry no lastModified: a date that changes on every read teaches Google to ignore it.
  const pages = [
    { path: "", priority: 1, changeFrequency: "daily" as const },
    { path: "/tips", priority: 0.9, changeFrequency: "daily" as const },
    { path: "/pro-record", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/matches", priority: 0.9, changeFrequency: "hourly" as const },
    { path: "/results", priority: 0.7, changeFrequency: "daily" as const },
    { path: "/markets", priority: 0.9, changeFrequency: "hourly" as const },
    { path: "/events", priority: 0.7, changeFrequency: "daily" as const },
    { path: "/proof", priority: 0.7, changeFrequency: "daily" as const },
    { path: "/battle", priority: 0.8, changeFrequency: "daily" as const },
    { path: "/app", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/ambassador", priority: 0.7, changeFrequency: "monthly" as const },
    { path: "/advertise", priority: 0.5, changeFrequency: "monthly" as const },
    { path: "/developers", priority: 0.6, changeFrequency: "monthly" as const },
    { path: "/partners", priority: 0.5, changeFrequency: "monthly" as const },
    { path: "/sign-up", priority: 0.8, changeFrequency: "monthly" as const },
    { path: "/help", priority: 0.6, changeFrequency: "monthly" as const },
    ...["terms", "privacy", "responsible-gambling", "risk-disclosure", "kyc-policy"].map((s) => ({ path: `/legal/${s}`, priority: 0.3, changeFrequency: "yearly" as const })),
  ];
  const now = Date.now();
  // Match pages from the last RESULT_DAYS days to three days ahead, only those with a prediction (the same rule as the page's own robots tag)
  // each with the time it last changed.
  const all = await publicMatches(now, RESULT_DAYS, 3).catch(() => []);
  const keep = await pool(all, 8, async (m) => {
    const p = await matchPreview(m.id).catch(() => null);
    return p !== null;
  });
  const matches = all.filter((_, i) => keep[i]);
  const days = Array.from({ length: RESULT_DAYS + 1 }, (_, i) => lagosDay(now - i * 86_400_000));
  const dayHas = new Set(all.map((m) => lagosDay(Date.parse(m.startsAt))));
  return [
    ...pages.map((p) => ({ url: `${site.url}${p.path}`, changeFrequency: p.changeFrequency, priority: p.priority })),
    ...days.filter((d) => dayHas.has(d)).map((d, i) => ({ url: `${site.url}/results/${d}`, changeFrequency: i < 2 ? ("hourly" as const) : ("weekly" as const), priority: 0.5 })),
    ...matches.slice(0, 2000).map((m) => ({ url: `${site.url}${matchPath(m)}`, lastModified: new Date(m.updatedAt), changeFrequency: m.score ? ("monthly" as const) : ("hourly" as const), priority: m.score ? 0.4 : 0.6 })),
  ];
}
