import type { Metadata, Viewport } from "next";
import { SiteBanner } from "@/components/SiteBanner";
import { SeasonGreeting } from "@/components/SeasonGreeting";
import { VisitBeacon } from "@/components/VisitBeacon";
import { AppSetup } from "@/components/InstallApp";
import { Poppins } from "next/font/google";
import { site } from "@/lib/site";
import "./globals.css";
import { isStaging } from "@/lib/site";

const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  ...(isStaging ? { robots: { index: false, follow: false } } : {}),
  metadataBase: new URL(site.url),
  title: { default: `${site.name}: Sports Betting in Nigeria & Live Odds`, template: `%s · ${site.name}` },
  description: site.description,
  applicationName: site.name,
  keywords: ["sports betting Nigeria", "football betting", "live betting", "live odds", "football predictions", "free betting tips", "accumulator", "Nigeria", "naira"],
  alternates: { languages: { "en-NG": "/" } },
  openGraph: {
    type: "website",
    siteName: site.name,
    title: `${site.name} — ${site.tagline}`,
    description: site.description,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: site.name, description: site.description, site: `@${site.xHandle}`, creator: `@${site.xHandle}` },
  formatDetection: { telephone: false },
  // Search Console / Bing Webmaster ownership codes (the "HTML tag" method): set GOOGLE_SITE_VERIFICATION and BING_SITE_VERIFICATION in the server settings.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION.trim() } : {}),
    ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION.trim() } } : {}),
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#000000" },
    { media: "(prefers-color-scheme: dark)", color: "#030712" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-NG" className={poppins.variable}>
      <body className="min-h-dvh">
        {isStaging && (
          <div role="status" className="sticky top-0 z-50 bg-danger px-4 py-1.5 text-center text-xs font-extrabold tracking-wide text-white">
            TEST SITE (STAGING) · not the real Wealthora Bet · test money only · for security testing
          </div>
        )}
        <SeasonGreeting />
        <SiteBanner />
        {children}
        <VisitBeacon />
        <AppSetup />
      </body>
    </html>
  );
}
