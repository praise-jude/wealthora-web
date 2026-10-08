import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

/** Makes the site installable as a phone or desktop app ("Add to home screen"). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: site.name,
    short_name: site.name,
    description: site.description,
    start_url: "/dashboard?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000000",
    theme_color: "#000000",
    categories: ["sports", "entertainment"],
    icons: [
      { src: "/images/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { src: "/images/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
      { src: "/images/icon-512-maskable.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the app icon for these.
    shortcuts: [
      { name: "Sports", url: "/dashboard/sports", icons: [{ src: "/images/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "My bets", url: "/dashboard/bets", icons: [{ src: "/images/icon-192.png?v=2", sizes: "192x192" }] },
      { name: "Wallet", url: "/dashboard/wallet", icons: [{ src: "/images/icon-192.png?v=2", sizes: "192x192" }] },
    ],
  };
}
