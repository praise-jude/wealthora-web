import type { Metadata } from "next";
import { FaChartLine, FaCheck, FaFutbol, FaUsers } from "react-icons/fa6";
import { ButtonLink } from "@/components/ui/Button";
import { site } from "@/lib/site";
import { AD_SLOTS, freeSpots, MAX_WEEKS, type AdSlotKey } from "@/server/ads";
import { gameOff } from "@/server/gamecontrols";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = {
  title: "Advertise your business",
  description: `Put your business in front of football fans across Nigeria with a banner on ${site.name}: book online, pay weekly, see your clicks.`,
  alternates: { canonical: `${site.url}/advertise` },
};
export const dynamic = "force-dynamic";

const naira = (k: number) => `₦${(k / 100).toLocaleString("en-US")}`;
const WHERE: Record<AdSlotKey, string> = {
  home: "The first page everyone sees, under the live matches.",
  matches: "Every match page and the fixtures list: fans checking scores and predictions.",
  tips: "Our free AI Tips page, read every morning and shared on WhatsApp and Telegram.",
};

export default async function AdvertisePublicPage() {
  const [cfg, free, off] = await Promise.all([getSettings(), freeSpots().catch(() => null), gameOff("advertise")]);
  const slots = (Object.keys(AD_SLOTS) as AdSlotKey[]).map((k) => ({ key: k, name: AD_SLOTS[k].name, price: cfg[AD_SLOTS[k].priceKey] * 100, free: free?.[k] ?? 0 })).filter((s) => s.price > 0);
  const steps = [
    "Create a free account and add money to your wallet.",
    "Pick a spot, upload your banner, add your link (WhatsApp, Instagram or website) and choose 1 to " + MAX_WEEKS + " weeks.",
    "We check it, usually within a day. Your weeks start when it goes live.",
    "Watch your clicks come in from your dashboard.",
  ];
  return (
    <section className="bg-page px-[clamp(16px,4vw,80px)] py-[clamp(32px,6vw,64px)]">
      <div className="mx-auto flex max-w-[960px] flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="m-0 text-[clamp(26px,4vw,40px)] font-extrabold">Advertise to football fans across Nigeria</h1>
          <p className="m-0 max-w-2xl text-body">
            Phones, fashion, food, viewing centres, POS, events: if football fans are your customers, {site.name} puts your business in front of them every day. Book online in
            minutes, pay weekly, and see exactly how many people click.
          </p>
        </div>
        <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
          {[
            [<FaFutbol key="i" aria-hidden />, "Football fans, every day", "Live scores, match pages and AI tips bring people back daily."],
            [<FaUsers key="i" aria-hidden />, "Real local reach", "Visitors from across Nigeria, on phones and the Wealthora app."],
            [<FaChartLine key="i" aria-hidden />, "See your results", "Every click on your banner is counted and shown to you."],
          ].map(([icon, title, line]) => (
            <li key={String(title)} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4">
              <span className="text-2xl text-orange">{icon}</span>
              <strong>{title}</strong>
              <span className="text-sm text-muted">{line}</span>
            </li>
          ))}
        </ul>

        {off || slots.length === 0 ? (
          <p className="m-0 rounded-xl border border-line bg-card p-5 text-body">Advert bookings are closed for now. Check back soon.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <h2 className="m-0 text-xl font-extrabold">Spots and prices</h2>
            <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
              {slots.map((s) => (
                <li key={s.key} className="flex flex-col gap-1 rounded-xl border border-line bg-card p-4">
                  <strong className="text-lg">{s.name}</strong>
                  <span className="text-2xl font-extrabold text-orange">
                    {naira(s.price)}
                    <span className="text-sm font-semibold text-muted"> / week</span>
                  </span>
                  <span className="text-sm text-muted">{WHERE[s.key]}</span>
                  <span className="text-xs font-bold">{s.free === 0 ? "Fully booked right now" : `${s.free} spot${s.free === 1 ? "" : "s"} available`}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded-xl border border-line bg-card p-5">
          <h2 className="m-0 text-xl font-extrabold">How it works</h2>
          <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-body">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <p className="m-0 flex items-start gap-2 text-sm text-muted">
            <FaCheck aria-hidden className="mt-1 shrink-0 text-success" /> If we can&apos;t accept your advert, the full amount goes straight back to your wallet. We don&apos;t
            accept betting or gambling, loans, crypto or investment schemes, adult content, or anything misleading.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <ButtonLink href="/sign-up?next=%2Fdashboard%2Fadvertise" shape="lg">
              Create account and book
            </ButtonLink>
            <ButtonLink href="/sign-in?next=%2Fdashboard%2Fadvertise" shape="lg" variant="outline">
              I have an account
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
