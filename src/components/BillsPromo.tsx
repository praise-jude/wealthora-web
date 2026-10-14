import Link from "next/link";
import { FaBolt, FaGraduationCap, FaMobileScreen, FaShieldHalved, FaTv, FaWifi } from "react-icons/fa6";

const ITEMS = [
  { icon: <FaMobileScreen />, name: "Airtime", line: "MTN · Glo · Airtel · 9mobile" },
  { icon: <FaWifi />, name: "Data", line: "All networks, every bundle" },
  { icon: <FaBolt />, name: "Electricity", line: "AEDC · IKEDC · EKEDC · IBEDC · PHED and more" },
  { icon: <FaTv />, name: "TV", line: "DStv · GOtv · StarTimes" },
  { icon: <FaGraduationCap />, name: "WAEC & JAMB", line: "Result checker · Registration · UTME PINs" },
];

/**
 * Advert for Airtime & Bills. `live` = VTpass keys are set (otherwise it says "coming soon" and only collects sign-ups).
 * `signedIn` sends members straight to the page; visitors go to sign-up first. `compact` = a slimmer card for the dashboard.
 */
export function BillsPromo({ live, signedIn, compact, pins = true }: { live: boolean; signedIn: boolean; compact?: boolean; pins?: boolean }) {
  // `pins` = WAEC/JAMB PINs are on sale (VTpass only).
  const items = pins ? ITEMS : ITEMS.filter((it) => it.name !== "WAEC & JAMB");
  const href = signedIn ? "/dashboard/bills" : "/sign-up";
  const cta = live ? (signedIn ? "Pay a bill now" : "Create free account to pay") : signedIn ? "See what's coming" : "Create free account";
  return (
    <section aria-labelledby="bills-ad" className={compact ? "" : "px-[clamp(16px,4vw,80px)] pt-[clamp(40px,6vw,72px)]"}>
      <div className={`relative mx-auto flex max-w-[1200px] flex-col gap-5 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#052e16_0%,#14532d_45%,#a16207_100%)] text-white ${compact ? "p-5" : "p-[clamp(20px,4vw,40px)]"}`}>
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-48 rounded-full bg-yellow-300/15 blur-2xl" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-yellow-300 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-black">{live ? "New" : "Coming soon"}</span>
          <span className="text-xs font-semibold text-white/80">Wealthora Pay · no betting needed</span>
        </div>
        <div className="flex flex-col gap-2">
          <h2 id="bills-ad" className={`m-0 font-extrabold leading-tight ${compact ? "text-xl" : "text-[clamp(24px,3.4vw,38px)]"}`}>
            {pins ? "Airtime, light, TV and WAEC PINs: pay all your bills in one place" : "Airtime, data, light and TV: pay all your bills in one place"}
          </h2>
          <p className="m-0 max-w-[720px] text-sm leading-relaxed text-white/85 sm:text-base">
            Top up any network, buy your AEDC or IKEDC prepaid token, renew DStv or GOtv{pins ? ", or get your WAEC result checker and JAMB PIN" : ""} in seconds, straight from your
            Wealthora wallet. If a payment fails, your money comes straight back.
          </p>
        </div>
        <ul className={`m-0 grid list-none gap-2 p-0 ${compact ? (pins ? "grid-cols-2 sm:grid-cols-5" : "grid-cols-2 sm:grid-cols-4") : pins ? "grid-cols-2 md:grid-cols-5" : "grid-cols-2 md:grid-cols-4"}`}>
          {items.map((it) => (
            <li key={it.name} className={`flex min-w-0 flex-col gap-1 rounded-xl bg-white/10 p-3 ring-1 ring-white/15 backdrop-blur-sm ${pins ? "last:col-span-2 md:last:col-span-1" : ""}`}>
              <span className="flex items-center gap-2 font-extrabold">
                <span aria-hidden className="text-yellow-300">
                  {it.icon}
                </span>
                {it.name}
              </span>
              <span className="text-xs leading-snug text-white/75">{it.line}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={href} prefetch={false} className="inline-flex h-12 items-center rounded-xl bg-yellow-300 px-6 font-extrabold text-black no-underline hover:bg-yellow-200">
            {cta}
          </Link>
          <span className="inline-flex items-center gap-1.5 text-xs text-white/80">
            <FaShieldHalved aria-hidden /> Instant delivery · automatic refund if it fails · receipts in your account
          </span>
        </div>
      </div>
    </section>
  );
}
