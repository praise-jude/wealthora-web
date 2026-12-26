import type { Metadata } from "next";
import { site } from "@/lib/site";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { preload } from "react-dom";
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
import { features, rewards, security } from "@/lib/data/landing";
import { getDict } from "@/server/lang";
import { formatDateTime } from "@/lib/format";
import { listOpenFixtures } from "@/server/betting";
import { getCurrentUser } from "@/server/auth";
import { listTips } from "@/server/tips";
import { currentRound } from "@/server/predict";
import { bigWins } from "@/server/extras";
import { BigWinsTicker } from "@/components/dashboard/GamesExtras";
import { describeCampaign, liveCampaigns } from "@/server/promos";
import { PredictPromo } from "@/components/landing/PredictPromo";
import { TipsStrip } from "@/components/TipsStrip";
import { anyGateway } from "@/server/gateways";
import { SponsorsBanner } from "@/components/landing/SponsorsBanner";
import { Stars } from "@/components/Reviews";
import { TelegramJoin } from "@/components/TelegramJoin";
import { AdSlot } from "@/components/AdSlot";
import { clockNow } from "@/lib/virtual";
import { liveStreams, matchPath, matchSlug } from "@/server/matchpages";
import { approvedReviews } from "@/server/proof";
import { RoyalInventraAd } from "@/components/RoyalInventraAd";
import { RoyalmanCloudAd } from "@/components/RoyalmanCloudAd";
import { BillsPromo } from "@/components/BillsPromo";
import { ApiPromo } from "@/components/ApiPromo";
import { billServices, billsEnabled } from "@/server/bills";
import { gameOff } from "@/server/gamecontrols";
import { listSponsors } from "@/server/sponsors";

export const dynamic = "force-dynamic";

// The site opens at www and without it; this tells search engines which one is the main address.
export const metadata: Metadata = { alternates: { canonical: `${site.url}/` } };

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
  // The first screen (photo, headline, buttons) needs only the settings and the language, both already loaded for the
  // site banner, so it is sent straight away; the rest of the page follows as soon as its data is ready. A phone then
  // paints the headline and the photo together instead of waiting for every list on the page.
  const [cfg, { t }] = await Promise.all([getSettings().catch(() => defaultSettings()), getDict()]);
  // The hero photo is the largest thing on a phone screen: name it at the top of the page (before the CSS),
  // so the phone starts downloading it straight away.
  preload(cfg.heroImage || photos.football.duel, { as: "image", fetchPriority: "high" });

  // Who we are, for Google's knowledge panel and AI assistants: the organisation, its contacts and profiles, and the site's search.
  const jsonLd = [
    {
      "@context": "https://schema.org", "@type": "Organization", name: site.name, url: site.url, logo: `${site.url}/images/icon-512.png?v=3`,
      email: site.supportEmail, telephone: `+${site.supportWhatsapp}`, sameAs: [site.telegramChannel, site.xUrl],
      contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: site.supportEmail, telephone: `+${site.supportWhatsapp}`, areaServed: "NG", availableLanguage: ["English"] },
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.url, description: site.description, inLanguage: "en-NG" },
    // The FAQ below, as questions and answers AI assistants and Google can read.
    {
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: t.faq.items.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-black px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,110px)] text-white">
        {cfg.heroImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cfg.heroImage} alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover" />
        ) : (
          // The site's own photos: football, basketball and tennis side by side on wide screens, football alone on phones.
          // The basketball and tennis photos sit in <picture> with a wide-screen source, so a phone never downloads them
          // (a hidden <img> is still fetched, and on a slow phone it competes with the football photo Google times).
          <div className="absolute inset-0 -z-20 grid sm:grid-cols-3" aria-hidden>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photos.football.duel} alt="" fetchPriority="high" className="size-full object-cover" />
            <picture className="hidden sm:contents"><source media="(min-width: 640px)" srcSet={photos.basketball.shot} /><img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt="" className="size-full object-cover" /></picture>
            <picture className="hidden sm:contents"><source media="(min-width: 640px)" srcSet={photos.tennis.backhand} /><img src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==" alt="" className="size-full object-cover object-[50%_25%]" /></picture>
          </div>
        )}
        {/* Keeps the headline readable over any picture. */}
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 via-black/70 to-black/35" />
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-center gap-14">
          <div className="flex flex-col gap-6">
            <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WEALTHORA BET</span>
            <h1 className="m-0 text-[clamp(36px,5.2vw,60px)] font-extrabold leading-[1.08] text-balance">{t.hero.title}</h1>
            <p className="m-0 max-w-[540px] text-lg leading-relaxed text-gray-300 text-pretty">
              {t.hero.body}
            </p>
            <div className="flex flex-wrap gap-3.5">
              <ButtonLink href="/sign-up" size="lg">
                {t.hero.cta}
              </ButtonLink>
              <ButtonLink href="/#matches" size="lg" variant="outline-dark">
                {t.hero.matches}
              </ButtonLink>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-[22px] gap-y-2 p-0 text-[13px] text-gray-400">
              <li className="flex items-center gap-2">
                <FaShieldHalved className="text-orange" aria-hidden />
                {t.hero.adult}
              </li>
              <li className="flex items-center gap-2">
                <FaLock className="text-orange" aria-hidden />
                {t.hero.locked}
              </li>
              <li className="flex items-center gap-2">
                <FaWallet className="text-orange" aria-hidden />
                {anyGateway() ? t.hero.payCard : t.hero.payBank}
              </li>
            </ul>
            <InstallApp variant="dark" className="max-w-[460px]" />
          </div>

          {/* A sample bet slip, built from the next real fixture when there is one (the example shows until it arrives). */}
          <Suspense fallback={<BetSlip />}>
            <LiveBetSlip />
          </Suspense>
        </div>
      </section>

      <Suspense fallback={<div className="min-h-dvh" aria-hidden />}>
        <LandingRest />
      </Suspense>
    </>
  );
}

type Fixture = Awaited<ReturnType<typeof listOpenFixtures>>[number];

async function LiveBetSlip() {
  const open = await listOpenFixtures().catch(() => []);
  return <BetSlip lead={open[0]} />;
}

function BetSlip({ lead }: { lead?: Fixture }) {
  const leadMarket = mainMarket(lead?.sport);
  const leadOutcomes = outcomesOf(leadMarket, lead?.sport);
  return (
    <div className="w-full max-w-[420px] justify-self-end rounded-2xl bg-white p-6 text-gray-800 shadow-float" aria-hidden>
      <div className="flex items-center justify-between border-b border-gray-200 pb-3">
        <span className="text-sm font-extrabold">Bet slip</span>
        <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-bold text-gray-600">Single</span>
      </div>
      <div className="flex items-start justify-between gap-3 py-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-bold">{lead ? `${lead.home} to win` : "Home team to win"}</span>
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
  );
}

/** Everything below the first screen. */
async function LandingRest() {
  // Everything the page needs, in one round (each part on its own, so one slow source can't hold up the others).
  const [open, tips, viewer, round, campaigns, wins, reviews, streams, cfg, { t }, sponsors] = await Promise.all([
    listOpenFixtures().catch(() => []), listTips(3).catch(() => []), getCurrentUser().catch(() => null), currentRound().catch(() => null), liveCampaigns().catch(() => []),
    bigWins(20).catch(() => []), approvedReviews(6).catch(() => []), liveStreams().catch(() => []),
    getSettings().catch(() => defaultSettings()), getDict(), listSponsors().catch(() => []),
  ]);
  const fixtures = open.slice(0, 6);
  const openBySport = (sport: string) => open.filter((f) => f.sport === sport).length;
  // Only promote what is actually switched on.
  const slides: PromoSlide[] = [
    { ...t.slides.newHere, href: "/sign-up" },
    ...(cfg.accaBoost ? [{ ...t.slides.boost, href: "/sign-up" }] : []),
    ...(cfg.cashOut ? [{ ...t.slides.cashOut, href: "/help" }] : []),
    { ...t.slides.codes, href: "/sign-up" },
  ]
    .slice(0, 4)
    // Pictures chosen in Admin → Content come first; otherwise each slide gets one of the site's own sports photos.
    .map((s, i) => ({ ...s, image: cfg.bannerImages.length ? cfg.bannerImages[i % cfg.bannerImages.length] : bannerPhotos[i % bannerPhotos.length] }));


  return (
    <>
      {/* Banner */}
      <section className="px-[clamp(20px,4vw,80px)] pt-[clamp(28px,4vw,48px)]">
        <div className="mx-auto max-w-[1200px]">
          {/* The drawn pitch is only the fallback for a slide with no photo; sending it when every slide has a photo added ~75 KB to the page. */}
          <PromoBanner slides={slides} art={slides.some((s) => !s.image) ? <PitchArt className="size-full" ball={false} /> : null} />
        </div>
      </section>

      {/* Pick your sport */}
      <section aria-labelledby="sports-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6">
          <h2 id="sports-title" className={h2}>
            {t.sportsTitle}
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
              {t.tipsTitle}
            </h2>
            <TipsStrip tips={tips} signedIn={Boolean(viewer)} />
          </div>
        </section>
      )}

      {streams.length > 0 && (
        <section aria-labelledby="live-now" className="px-[clamp(20px,4vw,80px)] pt-[clamp(32px,5vw,56px)]">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
            <h2 id="live-now" className={h2}>
              <span className="mr-2 inline-block size-3 animate-pulse rounded-full bg-danger align-middle" aria-hidden />
              Live now
            </h2>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3 p-0">
              {streams.map((m) => (
                <li key={m.id}>
                  <Link href={matchPath(m)} prefetch={false} className="flex flex-col gap-1 rounded-xl border border-danger bg-card p-4 text-ink no-underline hover:bg-field">
                    <span className="text-xs font-bold uppercase tracking-wide text-danger">📺 Watch live · {m.league}</span>
                    <strong className="text-lg">
                      {m.home} v {m.away}
                    </strong>
                    <span className="text-sm text-muted">{m.live ? `${m.live.home}–${m.live.away} ${m.live.note ?? ""}` : Date.parse(m.startsAt) <= clockNow() ? "Playing now" : "Starting soon"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {wins.length > 0 && (
        <div className="px-[clamp(20px,4vw,80px)] pt-6">
          <div className="mx-auto max-w-[1200px]">
            <BigWinsTicker wins={wins} />
          </div>
        </div>
      )}
      {round?.editable && <PredictPromo round={round} signedIn={Boolean(viewer)} />}
      {!(await gameOff("bills")) && <BillsPromo live={billsEnabled()} pins={billServices().education.length > 0} signedIn={Boolean(viewer)} />}
      {!(await gameOff("apipromo")) && !(await gameOff("api")) && <ApiPromo signedIn={Boolean(viewer)} />}
      {/* Our sister product: domains, hosting and websites (royalmancloud.com). */}
      <RoyalmanCloudAd />
      <div className="px-[clamp(16px,4vw,80px)] pt-[clamp(32px,5vw,56px)]">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-3">
          <TelegramJoin />
          <AdSlot slot="home" />
          <a href="/app" className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 text-ink no-underline hover:border-orange">
            <span className="flex flex-col">
              <strong>Get the Wealthora Bet app</strong>
              <span className="text-sm text-muted">Android download (3.4 MB) or add to your iPhone home screen.</span>
            </span>
            <span className="shrink-0 rounded-xl bg-[#3ddc84] px-4 py-2.5 text-sm font-extrabold text-black">Get the app</span>
          </a>
        </div>
      </div>

      {/* How it works */}
      <section id="how" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <h2 className={h2}>{t.how.title}</h2>
            <p className="m-0 max-w-[620px] leading-relaxed text-body">{t.how.sub}</p>
          </div>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-4 p-0">
            {t.how.steps.map((step, i) => (
              <li key={step} className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
                <span className="text-[13px] font-bold text-orange">0{i + 1}</span>
                <span className="font-semibold leading-snug">{step}</span>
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
              <h2 className={h2}>{t.matches.title}</h2>
              <p className="m-0 text-body">{t.matches.sub}</p>
            </div>
            <Link href="/sign-up" className="font-semibold">
              {t.matches.signUp}
            </Link>
          </div>
          {fixtures.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-card px-6 py-12 text-center">
              <span className="grid size-12 place-items-center rounded-lg bg-orange-tint text-xl text-orange" aria-hidden>
                <FaFutbol />
              </span>
              <p className="m-0 text-sm text-body">{t.matches.empty}</p>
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
                      {/* Football matches link to their public prediction page (internal links for Google). */}
                      {f.sport.toLowerCase() === "football" && !f.league.startsWith("Demo ") ? (
                        <Link href={matchPath({ id: f.id, slug: matchSlug(f) })} prefetch={false} className="text-ink no-underline hover:text-orange">
                          {f.home} <span className="font-normal text-muted">v</span> {f.away}
                        </Link>
                      ) : (
                        <>
                          {f.home} <span className="font-normal text-muted">v</span> {f.away}
                        </>
                      )}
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
          <h2 className={`${h2} text-center`}>{t.features.title}</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-5">
            {features.map((e) => (
              <div key={e.key} className="flex gap-4 rounded-lg border border-line bg-card p-6 shadow-card transition-transform duration-300 hover:-translate-y-1">
                <div className="grid size-12 flex-none place-items-center rounded-lg bg-orange-tint text-xl text-orange" aria-hidden>
                  {featureIcons[e.key]}
                </div>
                <div className="flex flex-col gap-1.5">
                  <h3 className="m-0 text-lg font-bold">{t.features.items[e.key].title}</h3>
                  <p className="m-0 text-sm leading-relaxed text-body">{t.features.items[e.key].body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <AgentSection rate={cfg.agentRate} t={t.agent} />

      {/* Rewards */}
      <section id="rewards" className={`${section} scroll-mt-16 bg-blue text-white`}>
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] items-center gap-12">
          <div className="flex flex-col gap-4">
            <h2 className={h2}>{t.rewards.title}</h2>
            <p className="m-0 leading-relaxed text-gray-200">{t.rewards.body}</p>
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
                  <h3 className="m-0 text-base font-bold">{t.rewards.items[r.key].title}</h3>
                  <p className="m-0 text-sm leading-relaxed text-gray-200">{t.rewards.items[r.key].body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security */}
      <section id="security" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <h2 className={`${h2} text-center`}>{t.security.title}</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))] gap-5">
            {security.map((s) => (
              <div key={s.key} className="flex flex-col gap-2.5 border-t-2 border-orange py-2">
                <span className="mt-3.5 text-[22px] text-blue dark:text-series-actual" aria-hidden>
                  {securityIcons[s.key]}
                </span>
                <h3 className="m-0 text-base font-bold">{t.security.items[s.key].title}</h3>
                <p className="m-0 text-sm leading-relaxed text-body">{t.security.items[s.key].body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <RoyalInventraAd />
      {reviews.length > 0 && (
        <section aria-labelledby="reviews-title" className="px-[clamp(20px,4vw,80px)] pt-[clamp(40px,6vw,72px)]">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="reviews-title" className={h2}>
                What members say
              </h2>
              <Link href="/proof" prefetch={false} className="text-sm font-bold">
                See our full record →
              </Link>
            </div>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-3 p-0">
              {reviews.map((r) => (
                <li key={r.id} className="flex flex-col gap-2 rounded-xl border border-line bg-card p-4">
                  <Stars n={r.rating} />
                  <p className="m-0 text-sm leading-relaxed text-body">&ldquo;{r.text}&rdquo;</p>
                  <span className="text-xs text-muted">
                    {r.name}
                    {r.city ? `, ${r.city}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      <SponsorsBanner sponsors={sponsors} />
      <SupportBanner />

      {/* FAQ + safer gambling */}
      <section className={`${section} bg-page`}>
        <div className="mx-auto flex max-w-[780px] flex-col gap-6">
          <h2 className={`${h2} text-center`}>{t.faq.title}</h2>
          {t.faq.items.map((f) => (
            <FaqItem key={f.q} question={f.q} answer={f.a} />
          ))}
          <div id="responsible" className="rounded-lg border border-line bg-card p-5 text-[13px] leading-relaxed text-body">
            <strong className="text-ink">{t.faq.responsibleStrong}</strong> {t.faq.responsibleBody} <Link href="/legal/responsible-gambling">{t.faq.responsibleLink}</Link>{" "}
            {t.faq.responsibleAfter}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className={`${section} relative isolate overflow-hidden bg-black text-center text-white`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photos.boxing} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_35%]" />
        <div className="absolute inset-0 -z-10 bg-black/70" />
        <div className="mx-auto flex max-w-[700px] flex-col items-center gap-5">
          <h2 className="m-0 text-[clamp(30px,4vw,44px)] font-extrabold leading-tight">{t.cta.title}</h2>
          <p className="m-0 leading-relaxed text-gray-300">{t.cta.body}</p>
          <ButtonLink href="/sign-up" size="lg">
            {t.hero.cta}
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
