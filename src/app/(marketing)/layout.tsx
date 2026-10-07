import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";
import { getLang } from "@/server/lang";
import { isLite } from "@/server/lite";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  // The public pages can be read in Pidgin, Yoruba, Hausa or Igbo; screen readers and browsers are told which.
  const [lang, lite] = await Promise.all([getLang(), isLite()]);
  return (
    <div lang={lang} data-lite={lite || undefined} className="flex min-h-dvh flex-col overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-orange focus:px-4 focus:py-2 focus:text-white">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
