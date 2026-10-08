import { FaArrowRight, FaBarcode, FaBolt, FaBoxesStacked, FaChartLine, FaCodeBranch, FaGooglePlay, FaShieldHalved } from "react-icons/fa6";

/**
 * House advert for Royal Inventra (the owner's stock-taking and POS app on Google Play). Shown on the home page, the member dashboard
 * and the agent portal (agents run shops, the app's best audience). `compact` is the slim version for inside the member area.
 */
const SITE = "https://www.royalinventra.com.ng";
// The app on Google Play; the referrer tells Play Console the install came from this advert.
const PLAY = "https://play.google.com/store/apps/details?id=com.judeewah.royalinventra&referrer=utm_source%3Dwealthorabet%26utm_medium%3Dbanner%26utm_campaign%3Dhouse_ad";
const UTM = "?utm_source=wealthorabet&utm_medium=banner&utm_campaign=house_ad";

const FEATURES: [React.ReactNode, string][] = [
  [<FaBarcode key="b" />, "Barcode scan & stock count"],
  [<FaBolt key="p" />, "Fast POS sales & receipts"],
  [<FaCodeBranch key="m" />, "Many shops & warehouses"],
  [<FaChartLine key="a" />, "AI sales forecast & reorder alerts"],
];

/** A drawn phone showing the app: stock list, a low-stock alert and today's sales. */
function Phone() {
  const items: [string, string, string][] = [
    ["Indomie (carton)", "42", "ok"],
    ["Peak Milk 400g", "6", "low"],
    ["Golden Penny Flour", "18", "ok"],
    ["Coca-Cola 50cl", "120", "ok"],
  ];
  return (
    <div className="relative mx-auto w-[220px] flex-none rotate-[4deg] rounded-[34px] border-[6px] border-[#1c1a3a] bg-[#0b0a1f] p-2 shadow-[0_30px_60px_-15px_rgba(0,0,0,.7),0_0_0_1px_rgba(255,215,90,.25)]" aria-hidden>
      <div className="mx-auto mb-2 h-1.5 w-16 rounded-full bg-white/15" />
      <div className="flex flex-col gap-2 rounded-[24px] bg-gradient-to-b from-[#f7f5ff] to-white p-3 text-[#1a1640]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold">Royal Inventra</span>
          <span className="rounded-full bg-[#ffd75a] px-1.5 py-0.5 text-[8px] font-extrabold text-[#3a2a00]">PRO</span>
        </div>
        <div className="rounded-xl bg-gradient-to-r from-[#3b2bb5] to-[#6a3df0] p-2.5 text-white">
          <span className="block text-[8px] uppercase tracking-wider opacity-80">Today&apos;s sales</span>
          <span className="block text-base font-extrabold">₦486,200</span>
          <span className="mt-1 flex h-6 items-end gap-0.5">
            {[30, 45, 38, 60, 52, 75, 90].map((h, i) => (
              <span key={i} className="flex-1 rounded-sm bg-white/70" style={{ height: `${h}%` }} />
            ))}
          </span>
        </div>
        <div className="flex items-center gap-1.5 rounded-lg bg-[#fff1e6] px-2 py-1.5 text-[9px] font-semibold text-[#b54a00]">⚠ Peak Milk is running low: reorder 24</div>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map(([name, qty, st]) => (
            <li key={name} className="flex items-center justify-between rounded-md bg-[#f1effa] px-2 py-1 text-[9px]">
              <span className="truncate font-semibold">{name}</span>
              <span className={`font-extrabold ${st === "low" ? "text-[#d33]" : "text-[#2b8a3e]"}`}>{qty}</span>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-1.5 text-center text-[9px] font-bold text-white">
          <span className="rounded-md bg-[#1a1640] py-1.5">📷 Scan</span>
          <span className="rounded-md bg-[#ffb800] py-1.5 text-[#3a2a00]">+ Sell</span>
        </div>
      </div>
    </div>
  );
}

export function RoyalInventraAd({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <a
        href={PLAY}
        target="_blank"
        rel="noopener sponsored"
        className="group flex flex-wrap items-center gap-3 rounded-xl bg-gradient-to-r from-[#1a1250] via-[#2a1a7a] to-[#3a2a00] px-4 py-3 text-white no-underline ring-1 ring-[#ffd75a]/30 hover:ring-[#ffd75a]"
      >
        <span className="grid size-10 flex-none place-items-center rounded-lg bg-[#ffd75a] text-lg text-[#2a1a00]">
          <FaBoxesStacked aria-hidden />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[10px] font-extrabold tracking-[.16em] text-[#ffd75a]">SPONSORED · ROYAL INVENTRA</span>
          <span className="text-sm font-bold">Own a shop? Count stock, sell and see profit from your phone. Free to start.</span>
        </span>
        <span className="inline-flex h-9 flex-none items-center gap-1.5 rounded-full bg-white px-4 text-xs font-extrabold text-[#1a1250] group-hover:bg-[#ffd75a]">
          <FaGooglePlay aria-hidden /> Get the app
        </span>
      </a>
    );
  }

  return (
    <section aria-label="Royal Inventra: sponsored" className="px-[clamp(16px,4vw,80px)] py-[clamp(28px,5vw,56px)]">
      <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-3xl bg-[radial-gradient(120%_140%_at_0%_0%,#3b2bb5_0%,#1a1250_45%,#0b0a1f_100%)] p-[clamp(20px,4vw,48px)] text-white ring-1 ring-[#ffd75a]/25">
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[#ffd75a]/15 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-32 left-1/3 size-80 rounded-full bg-[#6a3df0]/30 blur-3xl" aria-hidden />
        <div className="relative grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="flex min-w-0 flex-col gap-4">
            <span className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold tracking-[.18em] text-[#ffd75a]">
              <span className="rounded-full bg-[#ffd75a] px-2 py-0.5 tracking-normal text-[#2a1a00]">SPONSORED</span> ROYAL INVENTRA · NOW ON GOOGLE PLAY
            </span>
            <h2 className="m-0 text-[clamp(26px,4vw,44px)] font-extrabold leading-[1.08]">
              Smart Inventory. <span className="bg-gradient-to-r from-[#ffd75a] to-[#ffb800] bg-clip-text text-transparent">Smarter Business.</span>
            </h2>
            <p className="m-0 max-w-xl text-[15px] leading-relaxed text-[#d9d4ff]">
              Run your whole shop from your phone. Royal Inventra is the AI-powered stock-taking and POS app built for Nigerian businesses: know exactly what&apos;s on
              your shelves, sell faster, stop losses and see your profit every day.
            </p>
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
              {FEATURES.map(([icon, text]) => (
                <li key={text} className="flex items-center gap-2.5 rounded-xl bg-white/[.07] px-3 py-2.5 text-sm font-semibold ring-1 ring-white/10">
                  <span className="grid size-8 flex-none place-items-center rounded-lg bg-[#ffd75a] text-[#2a1a00]">{icon}</span>
                  {text}
                </li>
              ))}
            </ul>
            <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#d9d4ff]">
              <span className="font-bold text-white">Free to start</span>
              <span>14-day free trial</span>
              <span>From ₦5,000/month</span>
              <span className="inline-flex items-center gap-1">
                <FaShieldHalved className="text-[#ffd75a]" aria-hidden /> Encrypted, two-step login
              </span>
            </p>
            <p className="m-0 text-xs text-[#b9b2ee]">For supermarkets, pharmacies, restaurants, boutiques, electronics, wholesale, hotels, schools and more.</p>
            <div className="flex flex-wrap gap-3">
              <a href={PLAY} target="_blank" rel="noopener sponsored" className="inline-flex h-12 items-center gap-2.5 rounded-xl bg-black px-5 text-white no-underline ring-1 ring-white/25 hover:ring-[#ffd75a]">
                <FaGooglePlay className="text-xl text-[#ffd75a]" aria-hidden />
                <span className="flex flex-col leading-tight">
                  <span className="text-[10px] uppercase tracking-wider text-gray-300">Get it on</span>
                  <span className="text-base font-extrabold">Google Play</span>
                </span>
              </a>
              <a href={`${SITE}${UTM}`} target="_blank" rel="noopener sponsored" className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-r from-[#ffd75a] to-[#ffb800] px-5 text-sm font-extrabold text-[#2a1a00] no-underline hover:brightness-110">
                Start free <FaArrowRight aria-hidden />
              </a>
            </div>
            <span className="flex items-center gap-1.5 text-xs text-[#b9b2ee]">
              <FaBoxesStacked className="text-[#ffd75a]" aria-hidden /> Made for businesses that move fast · royalinventra.com.ng
            </span>
          </div>
          <div className="hidden sm:block">
            <Phone />
          </div>
        </div>
      </div>
    </section>
  );
}
