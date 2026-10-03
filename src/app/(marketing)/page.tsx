import Link from "next/link";
import type { ReactNode } from "react";
import {
  FaBookOpen,
  FaBookOpenReader,
  FaBuilding,
  FaChartPie,
  FaClipboardList,
  FaCoins,
  FaCreditCard,
  FaGift,
  FaGlobe,
  FaIdCard,
  FaLock,
  FaMoneyBillTransfer,
  FaSatelliteDish,
  FaShieldHalved,
  FaUserGroup,
  FaUserLock,
  FaUserPlus,
} from "react-icons/fa6";
import { FaqItem } from "@/components/landing/FaqItem";
import { PropertyCard } from "@/components/landing/PropertyCard";
import { ButtonLink } from "@/components/ui/Button";
import { HeroShowcase, NextChapterBanner, OpportunitiesSection, SupportBanner } from "@/components/landing/PhotoBanners";
import { ecosystem, faq, heroBars, rewards, security, steps } from "@/lib/data/landing";
import { getFeaturedProperties } from "@/server/queries/landing";

export const dynamic = "force-dynamic";

const ecoIcons: Record<(typeof ecosystem)[number]["key"], ReactNode> = {
  earn: <FaCoins />,
  refer: <FaUserPlus />,
  read: <FaBookOpen />,
  invest: <FaBuilding />,
  manage: <FaChartPie />,
  withdraw: <FaMoneyBillTransfer />,
};
const rewardIcons: Record<(typeof rewards)[number]["key"], ReactNode> = {
  referral: <FaUserGroup />,
  read: <FaBookOpenReader />,
  promo: <FaGift />,
};
const securityIcons: Record<(typeof security)[number]["key"], ReactNode> = {
  account: <FaUserLock />,
  kyc: <FaIdCard />,
  monitoring: <FaSatelliteDish />,
  payments: <FaCreditCard />,
  audit: <FaClipboardList />,
};

const section = "px-[clamp(20px,4vw,80px)] py-[clamp(56px,8vw,96px)]";
const h2 = "m-0 text-[clamp(28px,3.5vw,40px)] font-extrabold leading-tight";

export default async function LandingPage() {
  const properties = await getFeaturedProperties();

  return (
    <>
      {/* Hero */}
      <section className="bg-black px-[clamp(20px,4vw,80px)] py-[clamp(48px,8vw,110px)] text-white">
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] items-center gap-14">
          <div className="flex flex-col gap-6">
            <span className="text-[13px] font-semibold tracking-[.2em] text-orange">WEALTHORA</span>
            <h1 className="m-0 text-[clamp(36px,5.2vw,60px)] font-extrabold leading-[1.08] text-balance">Your Gateway to Digital Wealth.</h1>
            <p className="m-0 max-w-[540px] text-lg leading-relaxed text-gray-300 text-pretty">
              Discover opportunities to earn rewards, explore property investments, manage your digital assets and build your financial future from one secure
              platform.
            </p>
            <div className="flex flex-wrap gap-3.5">
              <ButtonLink href="/#properties" size="lg">
                Explore Opportunities
              </ButtonLink>
              <ButtonLink href="/sign-up" size="lg" variant="outline-dark">
                Create Account
              </ButtonLink>
            </div>
            <ul className="m-0 flex list-none flex-wrap gap-x-[22px] gap-y-2 p-0 text-[13px] text-gray-400">
              <li className="flex items-center gap-2">
                <FaShieldHalved className="text-orange" aria-hidden />
                KYC-verified accounts
              </li>
              <li className="flex items-center gap-2">
                <FaLock className="text-orange" aria-hidden />
                2FA &amp; audit trails
              </li>
              <li className="flex items-center gap-2">
                <FaGlobe className="text-orange" aria-hidden />
                NGN · USD · GBP · EUR
              </li>
            </ul>
          </div>

          <div className="relative aspect-square w-full max-w-[560px] justify-self-end">
            <HeroShowcase />
            <div className="absolute bottom-0 left-0 flex w-[min(300px,80%)] flex-col gap-3 rounded-xl bg-white p-5 text-gray-800 shadow-float">
              <div className="flex justify-between text-xs text-gray-500">
                <span>Portfolio value</span>
                <span className="font-semibold text-success">Actual</span>
              </div>
              <div className="text-[26px] font-extrabold">₦4,820,500</div>
              <div className="flex h-12 items-end gap-[5px]" aria-hidden>
                {heroBars.map((h, i) => (
                  <div key={i} className="flex-1 rounded-t-[3px] bg-orange" style={{ height: `${h}%` }} />
                ))}
              </div>
              <div className="flex justify-between text-xs text-gray-500">
                <span>3 active properties</span>
                <span>Updated today</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <div className="flex flex-col items-center gap-3 text-center">
            <h2 className={h2}>How Wealthora Works</h2>
            <p className="m-0 max-w-[620px] leading-relaxed text-body">Seven clear steps — verification comes before investment, always.</p>
          </div>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-4 p-0">
            {steps.map((t, i) => (
              <li key={t} className="flex flex-col gap-3 rounded-lg border border-line bg-card p-5">
                <span className="text-[13px] font-bold text-orange">0{i + 1}</span>
                <span className="font-semibold leading-snug">{t}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <OpportunitiesSection />

      <NextChapterBanner />

      {/* Ecosystem */}
      <section className={`${section} bg-page`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <h2 className={`${h2} text-center`}>The Wealthora Ecosystem</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-5">
            {ecosystem.map((e) => (
              <div key={e.key} className="flex gap-4 rounded-lg border border-line bg-card p-6 shadow-card transition-transform duration-300 hover:-translate-y-1">
                <div className="grid size-12 flex-none place-items-center rounded-lg bg-orange-tint text-xl text-orange" aria-hidden>
                  {ecoIcons[e.key]}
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

      {/* Featured properties */}
      <section id="properties" className={`${section} scroll-mt-16`}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex flex-col gap-2">
              <h2 className={h2}>Featured Properties</h2>
              <p className="m-0 text-body">Targets shown are projections. Funds are tracked in a transparent ledger.</p>
            </div>
            <Link href="/dashboard/explore" className="font-semibold">
              View all properties →
            </Link>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,290px),1fr))] gap-6">
            {properties.map((p) => (
              <PropertyCard key={p.id} p={p} />
            ))}
          </div>
        </div>
      </section>

      {/* Rewards */}
      <section id="rewards" className={`${section} scroll-mt-16 bg-blue text-white`}>
        <div className="mx-auto grid max-w-[1200px] grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] items-center gap-12">
          <div className="flex flex-col gap-4">
            <h2 className={h2}>Rewards That Respect the Rules</h2>
            <p className="m-0 leading-relaxed text-gray-200">
              Rewards live in a separate Reward Wallet — never mixed with your funding or investment balances. Every credit has a ledger entry.
            </p>
          </div>
          <div className="flex flex-col gap-3.5">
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
          <h2 className={`${h2} text-center`}>Built Like a Financial System</h2>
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

      {/* FAQ + risk disclosure */}
      <section className={`${section} bg-page`}>
        <div className="mx-auto flex max-w-[780px] flex-col gap-6">
          <h2 className={`${h2} text-center`}>Frequently Asked Questions</h2>
          {faq.map((f) => (
            <FaqItem key={f.q} question={f.q} answer={f.a} />
          ))}
          <div id="risk" className="rounded-lg border border-line bg-card p-5 text-[13px] leading-relaxed text-body">
            <strong className="text-ink">Risk disclosure.</strong> Property and crypto-related investments carry risk, including loss of capital. Projected and
            target figures are estimates and not guaranteed. Past performance does not indicate future results. Availability depends on your country and
            verification status.
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className={`${section} bg-black text-center text-white`}>
        <div className="mx-auto flex max-w-[700px] flex-col items-center gap-5">
          <h2 className="m-0 text-[clamp(30px,4vw,44px)] font-extrabold leading-tight">Start Your Wealthora Journey</h2>
          <p className="m-0 leading-relaxed text-gray-300">Create your account in minutes. Verify once, then explore everything you&apos;re eligible for.</p>
          <ButtonLink href="/sign-up" size="lg">
            Create Account
          </ButtonLink>
        </div>
      </section>
    </>
  );
}
