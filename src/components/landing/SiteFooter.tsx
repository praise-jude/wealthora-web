import Link from "next/link";
import { FaAndroid, FaArrowRight, FaCloud, FaEnvelope, FaPhone, FaTelegram, FaWhatsapp, FaXTwitter } from "react-icons/fa6";
import { DataSaverToggle } from "@/components/DataSaver";
import { callUrl, formatPhone, site, whatsappUrl } from "@/lib/site";
import { isLite } from "@/server/lite";
import { EmailLink, EmailText } from "@/components/ui/EmailLink";

/** Our sister product (Royalman Digital Concepts): domains, hosting and cloud. Tagged so its visits from this site can be counted. */
const ROYALMAN_CLOUD = "https://www.royalmancloud.com/?utm_source=wealthorabet&utm_medium=footer";

const links = [
  { href: "/help", label: "Help centre" },
  { href: "/#sponsors", label: "Partner with us" },
  { href: "/legal/terms", label: "Terms" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/responsible-gambling", label: "Responsible gambling" },
  { href: "/legal/risk-disclosure", label: "Betting risk" },
  { href: "/legal/kyc-policy", label: "KYC policy" },
  { href: "/ambassador", label: "Become an Ambassador" },
  { href: "/advertise", label: "Advertise with us" },
  { href: "/developers", label: "Developers" },
  { href: "/partners", label: "Partners" },
];

export async function SiteFooter() {
  const lite = await isLite();
  return (
    <footer className="bg-gray-950 px-[clamp(20px,4vw,80px)] py-7 text-[13px] text-gray-400">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Contact support">
          <span className="font-semibold text-gray-200">Need help?</span>
          <EmailLink email={site.supportEmail} className="inline-flex min-h-8 items-center gap-2">
            <FaEnvelope className="text-orange" aria-hidden />
            <EmailText email={site.supportEmail} />
          </EmailLink>
          <a href={whatsappUrl("Hello Wealthora Bet, I need help with")} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-2">
            <FaWhatsapp className="text-orange" aria-hidden />
            WhatsApp {formatPhone(site.supportWhatsapp)}
          </a>
          <a href="/app" className="inline-flex min-h-8 items-center gap-2">
            <FaAndroid className="text-orange" aria-hidden />
            Get the app
          </a>
          <a href={site.telegramChannel} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-2">
            <FaTelegram className="text-orange" aria-hidden />
            Telegram tips
          </a>
          <a href={site.xUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-8 items-center gap-2">
            <FaXTwitter className="text-orange" aria-hidden />
            @{site.xHandle} on X
          </a>
          <a href={callUrl()} className="inline-flex min-h-8 items-center gap-2">
            <FaPhone className="text-orange" aria-hidden />
            Call {formatPhone(site.supportWhatsapp)}
          </a>
          <span className="ml-auto text-gray-300">
            <DataSaverToggle on={lite} compact />
          </span>
        </div>
        <a
          href={ROYALMAN_CLOUD}
          target="_blank"
          rel="noopener"
          className="group flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-gray-300 no-underline hover:border-orange/60 hover:text-gray-200"
        >
          <FaCloud className="shrink-0 text-2xl text-orange" aria-hidden />
          <span className="min-w-0 flex-1">
            <strong className="block text-[14px] text-white">Royalman Cloud: domains, hosting &amp; cloud</strong>
            Register .com, .com.ng, .ng, .net and .org domains in naira and host your website. From the makers of Wealthora Bet.
          </span>
          <span className="inline-flex items-center gap-2 font-bold text-orange group-hover:text-white">
            royalmancloud.com <FaArrowRight aria-hidden />
          </span>
        </a>
        <div className="flex flex-wrap justify-between gap-4 border-t border-white/8 pt-5">
          <span>© {new Date().getFullYear()} Wealthora Bet. 18+ only. Betting can be addictive. Please bet responsibly.</span>
          <nav aria-label="Legal" className="flex flex-wrap gap-5">
            {links.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
        <address className="not-italic text-[12px]">Office: Angwan Lamu Junction, vi und Ado, Karu, Nasarawa State, Nigeria.</address>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-4 text-[12px]">
          <span>
            Partnership and sponsorship enquiries:{" "}
            <a href={whatsappUrl("Hello Wealthora Bet, I'd like to talk about a partnership.")} target="_blank" rel="noopener noreferrer" className="font-semibold text-orange">
              talk to us
            </a>
          </span>
          <span>
            Built by{" "}
            <a href={ROYALMAN_CLOUD} target="_blank" rel="noopener" className="font-bold tracking-wide text-gray-200 hover:text-orange">
              ROYALMAN DIGITAL CONCEPTS
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
