import { FaEnvelope, FaHandshake, FaWhatsapp } from "react-icons/fa6";
import { site } from "@/lib/site";
import type { Sponsor } from "@/server/sponsors";
import { EmailLink } from "@/components/ui/EmailLink";

const PITCH = "Hello Wealthora Bet, I'd like to talk about sponsoring or advertising with you.";

/** The sponsors' logos, then a "Become a sponsor" call to action (the whole banner, while there are no sponsors yet). */
export function SponsorsBanner({ sponsors }: { sponsors: Sponsor[] }) {
  const headline = sponsors.filter((s) => s.tier === "headline");
  const partners = sponsors.filter((s) => s.tier !== "headline");
  const logo = (s: Sponsor, big: boolean) => {
    const img = (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={s.logo} alt={s.name} loading="lazy" className={`${big ? "h-16 max-w-[220px]" : "h-11 max-w-[150px]"} w-auto rounded-lg bg-white object-contain px-3 py-2`} />
    );
    return s.url ? (
      <a key={s.id} href={s.url} target="_blank" rel="noopener sponsored" title={s.name} className="transition hover:scale-105">
        {img}
      </a>
    ) : (
      <span key={s.id} title={s.name}>
        {img}
      </span>
    );
  };

  return (
    <section id="sponsors" aria-label="Sponsors" className="px-[clamp(16px,4vw,80px)] py-[clamp(32px,5vw,56px)]">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
        {sponsors.length > 0 && (
          <div className="flex flex-col items-center gap-5 text-center">
            <span className="text-[11px] font-extrabold tracking-[.18em] text-orange">PROUDLY SUPPORTED BY</span>
            {headline.length > 0 && <div className="flex flex-wrap items-center justify-center gap-5">{headline.map((s) => logo(s, true))}</div>}
            {partners.length > 0 && <div className="flex flex-wrap items-center justify-center gap-3">{partners.map((s) => logo(s, false))}</div>}
          </div>
        )}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0b1a3a] via-[#10204a] to-[#2a1606] p-[clamp(20px,4vw,40px)] text-white ring-1 ring-white/10">
          <div className="pointer-events-none absolute -right-10 -top-10 size-52 rounded-full bg-orange/20 blur-3xl" aria-hidden />
          <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex max-w-2xl flex-col gap-2">
              <span className="flex items-center gap-2 text-[11px] font-extrabold tracking-[.18em] text-orange">
                <FaHandshake aria-hidden /> {sponsors.length ? "JOIN THEM" : "SPONSORSHIP OPPORTUNITIES"}
              </span>
              <h2 className="m-0 text-[clamp(22px,3vw,32px)] font-extrabold leading-tight">Put your brand in front of Nigeria&apos;s sports fans</h2>
              <p className="m-0 text-sm leading-relaxed text-gray-300">
                Sponsor Wealthora Bet and reach football, basketball and virtual sports fans every day: your logo on our home page, banners in the app, match-day
                promotions and agent shops across the country. Packages for every budget.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {site.supportWhatsapp && (
                <a
                  href={`https://wa.me/${site.supportWhatsapp}?text=${encodeURIComponent(PITCH)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-orange px-5 text-sm font-bold text-white no-underline hover:bg-blue"
                >
                  <FaWhatsapp aria-hidden /> Become a sponsor
                </a>
              )}
              <EmailLink
                email={site.supportEmail}
                query={`?subject=${encodeURIComponent("Sponsorship enquiry")}&body=${encodeURIComponent(PITCH)}`}
                className="inline-flex h-11 items-center gap-2 rounded-full border border-white/30 px-5 text-sm font-bold text-white no-underline hover:border-orange hover:text-orange"
              >
                <FaEnvelope aria-hidden /> Email us
              </EmailLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
