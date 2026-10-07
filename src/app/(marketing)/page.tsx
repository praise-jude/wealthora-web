import Link from "next/link";
import type { ReactNode } from "react";
import {
  FaBolt,
  FaClipboardList,
  FaCreditCard,
  FaFutbol,
  FaGift,
  FaIdCard,
  FaLayerGroup,
  FaListCheck,
  FaLock,
  FaMoneyBillTransfer,
  FaReceipt,
  FaScaleBalanced,
  FaShieldHalved,
  FaUserGroup,
  FaUserLock,
  FaWallet,
} from "react-icons/fa6";
import { InstallApp } from "@/components/InstallApp";
import { AgentSection } from "@/components/landing/AgentSection";
import { FaqItem } from "@/components/landing/FaqItem";
import { SupportBanner } from "@/components/landing/PhotoBanners";
import { PitchArt } from "@/components/landing/PitchArt";
import { PromoBanner, type PromoSlide } from "@/components/landing/PromoBanner";
import { defaultSettings, getSettings } from "@/server/settings";
import { ButtonLink } from "@/components/ui/Button";
import { formatOdds, mainMarket, outcomesOf } from "@/lib/betting";
import { bannerPhotos, photos, sportCards } from "@/lib/data/photos";
import { faq, features, rewards, security, steps } from "@/lib/data/landing";
import { formatDateTime } from "@/lib/format";
import { listOpenFixtures } from "@/server/betting";
import { getCurrentUser } from "@/server/auth";
import { listTips } from "@/server/tips";
import { currentRound } from "@/server/predict";
import { describeCampaign, liveCampaigns } from "@/server/promos";
import { PredictPromo } from "@/components/landing/PredictPromo";
import { TipsStrip } from "@/components/TipsStrip";
import { paystackEnabled } from "@/server/paystack";

export const dynamic = "force-dynamic";

const featureIcons: Record<(typeof features)[number]["key"], ReactNode> = {
  odds: <FaScaleBalanced />,
  acca: <FaLayerGroup />,
  markets: <FaListCheck />,
  payout: <FaBolt />,
  wallet: <FaWallet />,
  withdraw: <FaMoneyBillTransfer />,
};
const rewardIcons: Record<(typeof rewards)[number]["key"], ReactNode> = {
  welcome: <FaGift />,
  referral: <FaUserGroup />,
  promo: <FaBolt />,
};
const securityIcons: Record<(typeof security)[number]["key"], ReactNode> = {
  account: <FaUserLock />,
  kyc: <FaIdCard />,
  ledger: <FaReceipt />,
  payments: <FaCreditCard />,
  audit: <FaClipboardList />,
};

const section = "px-[clamp(20px,4vw,80px)] py-[clamp(56px,8vw,96px)]";
const h2 = "m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight";

export default async function LandingPage() {
  const [open, tips, viewer, round, campaigns] = await Promise.all([
    listOpenFixtures().catch(() => []), listTips(3).catch(() => []), getCurrentUser().catch(() => null), currentRound().catch(() => null), liveCampaigns().catch(() => []),
  ]);
  const fixtures = open.slice(0, 6);
  const openBySport = (sport: string) => open.filter((f) => f.sport === sport).length;
  const lead = fixtures[0];
  const cfg = await getSettings().catch(() => defaultSettings());
  // Only promote what is actually switched on.
  const slides: PromoSlide[] = [
    { tag: "NEW HERE?", title: "Back your team in minutes", body: "Create your account, add funds and place your first bet. Odds are locked the moment you bet.", cta: "Create Account", href: "/sign-up" },
    ...(cfg.accaBoost ? [{ tag: "ACCUMULATOR BOOST", title: "Up to 25% extra on your accumulator winnings", body: "5 picks or more at odds of 1.20 and above. The more picks, the bigger the boost, shown in your slip before you bet.", cta: "Build an accumulator", href: "/sign-up" }] : []),
    ...(cfg.cashOut ? [{ tag: "CASH OUT", title: "Seen enough? Cash out early", body: "Settle an open bet for the amount offered while betting on its matches is still open.", cta: "See how it works", href: "/help" }] : []),
    { tag: "BOOKING CODES", title: "Share your slip with one code", body: "Turn your picks into a 6-character code. Friends load the same picks into their own slip.", cta: "Get started", href: "/sign-up" },
  ]
    .slice(0, 4)
    // Pictures chosen in Admin → Content come first; otherwise each slide gets one of the site's own sports photos.
    .map((s, i) => ({ ...s, image: cfg.bannerImages.length ? cfg.bannerImages[i % cfg.bannerImages.length] : bannerPhotos[i % bannerPhotos.length] }));
  const leadMarket = mainMarket(lead?.sport);
  const leadOutcomes = outcomesOf(leadMarket, lead?.sport);

  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-black px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,110px)] text-white">
        {cfg.heroImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cfg.heroImage} alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover" />
        ) : (
          // The site's own photos: football, basketball and tennis side by side on wide screens, football alone on phones.
          <div className="absolute inset-0 -z-20 grid sm:grid-cols-3" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos.football.duel} alt="" fetchPriority="high" className="size-full object-cover" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos.basketball.shot} alt="" className="hidden size-full object-cover sm:block" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos.tennis.backhand} alt="" className="hidden size-full object-cover object-[50%_25%] sm:block" />
          </div>
        )}
        {/* Keeps the headline readable over any picture. */}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/70 to-black/35" />
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-center gap-14">
          <div className="flex flex-col gap-6">
            <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WEALTHORA BET</span>
            <h1 className="m-0 text-[clamp(36px,5.2vw,60px)] font-extrabold leading-[1.08] text-balance">Back your team. Clear odds, fast payouts.</h1>
            <p className="m-0 max-w-[540px] text-lg leading-relaxed text-gray-300 text-pretty">
              Bet on the matches you follow with a simple bet slip, singles and accumulators, and winnings paid straight into your wallet.
            </p>
            <div className="flex flex-wrap gap-3.5">
              <ButtonLink href="/sign-up" size="lg">
                Create Account
              </ButtonLink>
              <ButtonLink href="/#matches" size="lg" variant="outline-dark">
                See today&apos;s matches
              </ButtonLink>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-[22px] gap-y-2 p-0 text-[13px] text-gray-400">
              <li className="flex items-center gap-2">
                <FaShieldHalved className="text-orange" aria-hidden />
                18+ only
              </li>
              <li className="flex items-center gap-2">
                <FaLock className="text-orange" aria-hidden />
                Odds locked when you bet
              </li>
              <li className="flex items-center gap-2">
                <FaWallet className="text-orange" aria-hidden />
                {paystackEnabled() ? "Card, bank transfer or crypto" : "Bank transfer or crypto"}
              </li>
            </ul>
            <InstallApp variant="dark" className="max-w-[460px]" />
          </div>

          {/* A sample bet slip, built from the next real fixture when there is one. */}
          <div className="w-full max-w-[420px] justify-self-end rounded-2xl bg-white p-6 text-gray-800 shadow-float" aria-hidden>
            <div className="flex items-center justify-between border-b border-gray-200 pb-3">
              <span className="text-sm font-extrabold">Bet slip</span>
              <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-bold text-gray-600">Single</span>
            </div>
            <div className="flex items-start justify-between gap-3 py-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="text-sm font-bold">{lead ? `${lead.home} to win` : "Home team to win"}</span>
                <span className="truncate text-xs text-gray-500">{lead ? `${lead.home} v ${lead.away}` : "Your match"}</span>
              </div>
              <span className="text-lg font-extrabold tabular-nums">{lead?.prices[`${leadMarket}:home`] ? formatOdds(lead.prices[`${leadMarket}:home`]!.odds) : "1.85"}</span>
            </div>
            <div className={`grid gap-2 ${leadOutcomes.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
              {leadOutcomes.map((o, i) => (
                <div key={o.key} className={`flex flex-col items-center rounded-md border py-2 text-xs ${i === 0 ? "border-orange bg-orange text-white" : "border-gray-200 bg-gray-50 text-gray-600"}`}>
                  <span>{o.label}</span>
                  <span className="text-sm font-bold tabular-nums">{lead?.prices[`${leadMarket}:${o.key}`] ? formatOdds(lead.prices[`${leadMarket}:${o.key}`]!.odds) : ["1.85", "3.40", "4.20"][i]}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex items-center justify-between rounded-lg bg-gray-100 px-4 py-3 text-xs text-gray-500">
              <span>Example only. Your slip shows your stake and return.</span>
            </div>
          </div>
        </div>
      </section>

      {/* Banner */}
      <section className="px-[clamp(20px,4vw,80px)] pt-[clamp(28px,4vw,48px)]">
        <div className="mx-auto max-w-[1200px]">
          <PromoBanner slides={slides} art={<PitchArt className="size-full" ball={false} />} />
        </div>
      </section>

      {/* Pick your sport */}
      <section aria-labelledby="sports-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
          <h2 id="sports-title" className={h2}>
            Pick your sport
          </h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-5">
            {sportCards.map((c) => {
              const n = openBySport(c.sport);
              return (
                <Link key={c.sport} href="/sign-up" className="group relative isolate flex aspect-[4/3] flex-col justify-end overflow-hidden rounded-2xl bg-black p-5 text-white no-underline shadow-card">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.photo} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_30%] transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                  <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/90 via-black/40 to-transparent" />
                  <span className="w-fit rounded-full bg-orange px-2.5 py-0.5 text-[11px] font-bold">{n > 0 ? `${n} match${n === 1 ? "" : "es"} open` : "Coming up"}</span>
                  <span className="mt-2 text-2xl font-extrabold">{c.sport}</span>
                  <span className="text-sm text-gray-200">{c.line}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* Featured picks */}
      {tips.length > 0 && (
        <section aria-labelledby="tips-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
            <h2 id="tips-title" className={h2}>
              Today&apos;s picks
            </h2>
            <TipsStrip tips={tips} signedIn={Boolean(viewer)} />
          </div>
        </section>
      )}

      {round?.editable && <PredictPromo round={round} signedIn={Boolean(viewer)} />}

      {/* How it works */}
      <section id="how" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <h2 className={h2}>How Wealthora Bet Works</h2>
            <p className="m-0 max-w-[620px] leading-relaxed text-body">Five steps from sign-up to payout.</p>
          </div>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-4 p-0">
            {steps.map((t, i) => (
              <li key={t} className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
                <span className="text-[13px] font-bold text-orange">0{i + 1}</span>
                <span className="font-semibold leading-snug">{t}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Upcoming matches */}
      <section id="matches" className={`${section} scroll-mt-16 bg-page`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h2 className={h2}>Upcoming Matches</h2>
              <p className="m-0 text-body">Odds can change until your bet is confirmed. Kick-off times are Nigeria time.</p>
            </div>
            <Link href="/sign-up" className="font-semibold">
              Sign up to bet →
            </Link>
          </div>
          {fixtures.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-card px-6 py-12 text-center">
              <span className="grid size-12 place-items-center rounded-lg bg-orange-tint text-xl text-orange" aria-hidden>
                <FaFutbol />
              </span>
              <p className="m-0 text-sm text-body">New fixtures are being added. Check back soon.</p>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-5">
              {fixtures.map((f) => (
                <article key={f.id} className="flex flex-col gap-4 rounded-lg border border-line bg-card p-5 shadow-card">
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {f.sport} · {f.league}
                    </span>
                    <h3 className="m-0 text-lg font-bold">
                      {f.home} <span className="font-normal text-muted">v</span> {f.away}
                    </h3>
                    <span className="text-xs text-muted">{formatDateTime(f.startsAt)}</span>
                  </div>
                  <dl className={`m-0 grid gap-2 ${outcomesOf(mainMarket(f.sport), f.sport).length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                    {outcomesOf(mainMarket(f.sport), f.sport).map((o) => (
                      <div key={o.key} className="flex flex-col items-center rounded-md border border-line bg-field py-2">
                        <dt className="text-xs text-muted">{o.label}</dt>
                        <dd className="m-0 text-sm font-bold tabular-nums">{f.prices[`${mainMarket(f.sport)}:${o.key}`] ? formatOdds(f.prices[`${mainMarket(f.sport)}:${o.key}`]!.odds) : "–"}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Features */}
      <section className={section}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <h2 className={`${h2} text-center`}>Everything on One Slip</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-5">
            {features.map((e) => (
              <div key={e.key} className="flex gap-4 rounded-lg border border-line bg-card p-6 shadow-card transition-transform duration-300 hover:-translate-y-1">
                <div className="grid size-12 flex-none place-items-center rounded-lg bg-orange-tint text-xl text-orange" aria-hidden>
                  {featureIcons[e.key]}
                </div>
                <div className="flex flex-col gap-1.5">
                  <h3 className="m-0 text-lg font-bold">{e.title}</h3>
                  <p className="m-0 text-sm leading-relaxed text-body">{e.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <AgentSection rate={cfg.agentRate} />

      {/* Rewards */}
      <section id="rewards" className={`${section} scroll-mt-16 bg-blue text-white`}>
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] items-center gap-12">
          <div className="flex flex-col gap-4">
            <h2 className={h2}>Bonuses With Clear Rules</h2>
            <p className="m-0 leading-relaxed text-gray-200">Bonuses and referral rewards sit in a separate Reward wallet, so you always know what is a bonus and what is your own money.</p>
          </div>
          <div className="flex flex-col gap-3.5">
            {campaigns.map((c) => (
              <div key={c.id} className="flex items-start gap-4 rounded-lg bg-orange p-5 text-white">
                <span className="mt-[3px] text-xl" aria-hidden>
                  <FaGift />
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="m-0 text-base font-bold">{c.name}</h3>
                  <p className="m-0 text-sm leading-relaxed">
                    {describeCampaign(c).replace(/^./, (x) => x.toUpperCase())}. Free bet odds {(c.minOdds / 100).toFixed(2)}+, valid {c.days} days. 18+, terms apply.
                  </p>
                </div>
              </div>
            ))}
            {rewards.map((r) => (
              <div key={r.key} className="flex items-start gap-4 rounded-lg bg-white/10 p-5">
                <span className="mt-[3px] text-xl text-orange" aria-hidden>
                  {rewardIcons[r.key]}
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="m-0 text-base font-bold">{r.title}</h3>
                  <p className="m-0 text-sm leading-relaxed text-gray-200">{r.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <h2 className={`${h2} text-center`}>Safe and Fair</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-5">
            {security.map((s) => (
              <div key={s.key} className="flex flex-col gap-2.5 border-t-2 border-orange py-2">
                <span className="mt-3.5 text-[22px] text-blue dark:text-series-actual" aria-hidden>
                  {securityIcons[s.key]}
                </span>
                <h3 className="m-0 text-base font-bold">{s.title}</h3>
                <p className="m-0 text-sm leading-relaxed text-body">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <SupportBanner />

      {/* FAQ + safer gambling */}
      <section className={`${section} bg-page`}>
        <div className="mx-auto flex max-w-[780px] flex-col gap-6">
          <h2 className={`${h2} text-center`}>Frequently Asked Questions</h2>
          {faq.map((f) => (
            <FaqItem key={f.q} question={f.q} answer={f.a} />
          ))}
          <div id="responsible" className="rounded-lg border border-line bg-card p-5 text-[13px] leading-relaxed text-body">
            <strong className="text-ink">18+ only. Please bet responsibly.</strong> Betting can be addictive and you can lose your stake. Bet only what you can afford to lose, never chase losses, and take a break if it
            stops being fun. Read our <Link href="/legal/responsible-gambling">Responsible Gambling</Link> page for help.
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className={`${section} relative isolate overflow-hidden bg-black text-center text-white`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.boxing} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_35%]" />
        <div className="absolute inset-0 -z-10 bg-black/70" />
        <div className="mx-auto flex max-w-[700px] flex-col items-center gap-5">
          <h2 className="m-0 text-[clamp(30px,4vw,44px)] font-extrabold leading-tight">Ready for the next round?</h2>
          <p className="m-0 leading-relaxed text-gray-300">Create your account in minutes and place your first bet. 18+ only.</p>
          <ButtonLink href="/sign-up" size="lg">
            Create Account
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
