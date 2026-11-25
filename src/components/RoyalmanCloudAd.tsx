import { FaArrowRight, FaCloud, FaEnvelope, FaGlobe, FaLock, FaMagnifyingGlass, FaServer, FaWhatsapp } from "react-icons/fa6";

/**
 * House advert for Royalman Cloud (royalmancloud.com: the owner's domains, hosting and website service, same company as Wealthora Bet).
 * Shown on the home page. Every claim here is taken from royalmancloud.com's own home page (checked 25 Nov 2026); keep it that way.
 */
const SITE = "https://www.royalmancloud.com";
const UTM = "?utm_source=wealthorabet&utm_medium=banner&utm_campaign=home_card";
const WHATSAPP = "https://wa.me/2348036305562?text=" + encodeURIComponent("Hello Royalman Cloud, I saw you on Wealthora Bet. I'd like a website / domain.");

const SERVICES: [React.ReactNode, string, string][] = [
  [<FaGlobe key="d" />, "Domains", ".com, .com.ng, .ng, .net, .org"],
  [<FaServer key="h" />, "Web hosting", "Free SSL and backups"],
  [<FaEnvelope key="e" />, "Websites & business email", "We set it up for you"],
  [<FaCloud key="c" />, "Cloud VPS", "For apps and bigger sites"],
];

/** A drawn domain search: the name you want, and it's free to register. */
function DomainSearch() {
  const rows: [string, string][] = [
    ["yourbusiness.com.ng", "Available"],
    ["yourbusiness.ng", "Available"],
    ["yourbusiness.com", "Available"],
  ];
  return (
    <div className="w-full max-w-[340px] rounded-2xl bg-white p-4 text-[#0b1530] shadow-[0_30px_60px_-15px_rgba(0,0,0,.6)] ring-1 ring-white/20" aria-hidden>
      <div className="flex items-center gap-2 rounded-xl border-2 border-[#ff9300] px-3 py-2.5 text-sm">
        <FaMagnifyingGlass className="text-[#ff9300]" />
        <span className="font-semibold">yourbusiness</span>
        <span className="ml-auto rounded-lg bg-[#000f9a] px-2.5 py-1 text-[11px] font-bold text-white">Search</span>
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
        {rows.map(([name, st]) => (
          <li key={name} className="flex items-center justify-between rounded-lg bg-[#f2f5ff] px-3 py-2 text-[12px]">
            <span className="font-bold">{name}</span>
            <span className="rounded-full bg-[#e7f8ee] px-2 py-0.5 text-[10px] font-extrabold text-[#16803c]">✓ {st}</span>
          </li>
        ))}
      </ul>
      <p className="m-0 mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-[#4b5563]">
        <FaLock className="text-[#16a34a]" /> Prices in naira · renewal price shown up front
      </p>
    </div>
  );
}

export function RoyalmanCloudAd() {
  return (
    <section aria-label="Royalman Cloud: domains, hosting and cloud" className="px-[clamp(16px,4vw,80px)] py-[clamp(28px,5vw,56px)]">
      <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl bg-[radial-gradient(120%_140%_at_100%_0%,#1b3a8f_0%,#0a1a4a_45%,#050b1f_100%)] p-[clamp(20px,4vw,48px)] text-white ring-1 ring-[#ff9300]/25">
        <div className="pointer-events-none absolute -left-24 -top-24 size-80 rounded-full bg-[#ff9300]/15 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 right-1/4 size-80 rounded-full bg-[#3b7de6]/25 blur-3xl" aria-hidden />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="flex min-w-0 flex-col gap-4">
            <span className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold tracking-[.18em] text-[#ffb347]">
              <span className="rounded-full bg-[#ff9300] px-2 py-0.5 tracking-normal text-black">FROM THE MAKERS OF WEALTHORA</span> ROYALMAN CLOUD
            </span>
            <h2 className="m-0 text-[clamp(26px,4vw,44px)] font-extrabold leading-[1.08]">
              Your Domains. Your Hosting. <span className="bg-gradient-to-r from-[#ffb347] to-[#ff9300] bg-clip-text text-transparent">Your Cloud.</span>
            </h2>
            <p className="m-0 max-w-xl text-[15px] leading-relaxed text-[#c9d7ee]">
              Take your business online. Register your name, host your website and get a professional info@yourbusiness email, with clear prices in naira and no hidden
              renewal jumps. The same team that runs Wealthora Bet runs it.
            </p>
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
              {SERVICES.map(([icon, title, sub]) => (
                <li key={title} className="flex items-center gap-2.5 rounded-xl bg-white/[.07] px-3 py-2.5 text-sm ring-1 ring-white/10">
                  <span className="grid size-8 flex-none place-items-center rounded-lg bg-[#ff9300] text-black">{icon}</span>
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="font-bold">{title}</span>
                    <span className="text-xs text-[#a9bde0]">{sub}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#c9d7ee]">
              <span className="font-bold text-white">Pay in naira</span>
              <span>Card or bank transfer</span>
              <span>Domain registered in your name</span>
            </p>
            <div className="flex flex-wrap gap-3">
              <a href={`${SITE}/${UTM}`} target="_blank" rel="noopener" className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffb347] to-[#ff9300] px-5 text-sm font-extrabold text-black no-underline hover:brightness-110">
                Find your domain <FaArrowRight aria-hidden />
              </a>
              <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="inline-flex h-12 items-center gap-2 rounded-xl bg-white/10 px-5 text-sm font-bold text-white no-underline ring-1 ring-white/25 hover:ring-[#ff9300]">
                <FaWhatsapp className="text-lg text-[#25d366]" aria-hidden /> Get a website built
              </a>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-[#a9bde0]">
              <FaCloud className="text-[#ff9300]" aria-hidden /> A service of Royalman Digital Concepts · royalmancloud.com
            </span>
          </div>
          <div className="hidden justify-center sm:flex">
            <DomainSearch />
          </div>
        </div>
      </div>
    </section>
  );
}
