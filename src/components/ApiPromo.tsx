import Link from "next/link";
import { FaBolt, FaBuildingColumns, FaCalculator, FaChartLine, FaCode, FaCommentSms, FaDatabase, FaImage, FaListCheck, FaMobileScreen, FaNewspaper, FaRankingStar, FaReceipt, FaRobot, FaScaleBalanced, FaShieldHalved, FaStore, FaTelegram, FaTrophy, FaWandMagicSparkles } from "react-icons/fa6";
import { ApiSamples } from "@/components/ApiSamples";
import { API_PRODUCTS } from "@/lib/api";
import { formatMoney } from "@/lib/format";

/** Every API we sell (keep in step with src/lib/api.ts, plus SMS, OTP and bills, which are paid per use). */
const ITEMS = [
  { icon: <FaWandMagicSparkles />, name: "AI Tips & Predictions" },
  { icon: <FaNewspaper />, name: "AI Match Previews" },
  { icon: <FaChartLine />, name: "Football Analytics" },
  { icon: <FaScaleBalanced />, name: "Odds Feed" },
  { icon: <FaRankingStar />, name: "Power Rankings" },
  { icon: <FaListCheck />, name: "Bet Slip Checker" },
  { icon: <FaCalculator />, name: "Bet Maths" },
  { icon: <FaTrophy />, name: "Prediction Contests" },
  { icon: <FaTelegram />, name: "Tipster Telegram Bot" },
  { icon: <FaRobot />, name: "AI Chat" },
  { icon: <FaMobileScreen />, name: "Phone Network Lookup" },
  { icon: <FaBuildingColumns />, name: "NUBAN Check" },
  { icon: <FaReceipt />, name: "Receipt Maker" },
  { icon: <FaImage />, name: "Betting Picture Maker" },
  { icon: <FaDatabase />, name: "Nigeria Data Pack" },
  { icon: <FaCommentSms />, name: "SMS" },
  { icon: <FaShieldHalved />, name: "OTP Verification" },
  { icon: <FaBolt />, name: "Airtime & Bills" },
  { icon: <FaStore />, name: "VTU Store (white-label)" },
];
/** The cheapest monthly plan of any product. */
const FROM = Math.min(...API_PRODUCTS.flatMap((p) => p.plans.map((x) => x.price)));

/**
 * Advert for the developer APIs (switch it off in Admin → Games → Game controls → "API sales banner"). Visitors go to the docs;
 * members go straight to Dashboard → Developer API to make a free sandbox key. `compact` = the slimmer dashboard card.
 */
export function ApiPromo({ signedIn, compact }: { signedIn: boolean; compact?: boolean }) {
  return (
    <section aria-labelledby="api-ad" className={compact ? "" : "px-[clamp(16px,4vw,80px)] pt-[clamp(40px,6vw,72px)]"}>
      <div className={`relative mx-auto flex max-w-[1200px] flex-col gap-5 overflow-hidden rounded-2xl bg-[linear-gradient(120deg,#0b1020_0%,#1e1b4b_50%,#0e7490_100%)] text-white ${compact ? "p-5" : "p-[clamp(20px,4vw,40px)]"}`}>
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-48 rounded-full bg-cyan-300/15 blur-2xl" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-cyan-300 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-black">For developers &amp; businesses</span>
          <span className="text-xs font-semibold text-white/80">Free sandbox key · pay in naira</span>
        </div>
        <div className="flex flex-col gap-2">
          <h2 id="api-ad" className={`m-0 font-extrabold leading-tight ${compact ? "text-xl" : "text-[clamp(24px,3.4vw,38px)]"}`}>
            Build your app on Wealthora APIs
          </h2>
          <p className="m-0 max-w-[760px] text-sm leading-relaxed text-white/85 sm:text-base">
            AI football predictions and previews, our own odds feed, power rankings, a bet slip checker, prediction contests for your brand, a ready AI assistant, NUBAN account
            checks, receipts and invoices, betting pictures, Nigeria data, SMS, OTP and airtime &amp; bills: one key, simple JSON, plans from {formatMoney(FROM / 100)} a month. Try every API free first.
          </p>
        </div>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {ITEMS.map((it) => (
            <li key={it.name} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold ring-1 ring-white/15">
              <span aria-hidden className="text-cyan-300">
                {it.icon}
              </span>
              {it.name}
            </li>
          ))}
        </ul>
        {!compact && <ApiSamples />}
        <div className="flex flex-wrap items-center gap-3">
          <Link href={signedIn ? "/dashboard/developer" : "/sign-up"} prefetch={false} className="inline-flex h-12 items-center gap-2 rounded-xl bg-cyan-300 px-6 font-extrabold text-black no-underline hover:bg-cyan-200">
            <FaCode aria-hidden /> {signedIn ? "Get a free sandbox key" : "Create free account for a key"}
          </Link>
          <Link href="/developers" prefetch={false} className="inline-flex h-12 items-center rounded-xl border border-white/30 px-5 font-bold text-white no-underline hover:border-cyan-300 hover:text-cyan-300">
            See the docs &amp; prices
          </Link>
        </div>
      </div>
    </section>
  );
}
