import { getSettings } from "@/server/settings";

/** The admin-controlled notice bar shown at the top of every page. Renders nothing when there is no notice (or if settings can't be read). */
export async function SiteBanner() {
  const s = await getSettings().catch(() => null);
  if (!s?.bannerText) return null;
  const warning = s.bannerLevel === "warning";
  return (
    <div role="status" data-testid="site-banner" className={warning ? "bg-orange px-4 py-2 text-center text-sm font-semibold text-white" : "bg-blue px-4 py-2 text-center text-sm font-semibold text-white"}>
      {s.bannerText}
    </div>
  );
}
