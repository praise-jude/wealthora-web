import Link from "next/link";
import { FaBars, FaBolt } from "react-icons/fa6";
import { LanguageSwitch } from "@/components/landing/LanguageSwitch";
import { MenuCloser } from "@/components/landing/MenuCloser";
import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { getDict } from "@/server/lang";
import { aiOff, gameOff } from "@/server/gamecontrols";

export async function SiteHeader() {
  const [{ lang, t }, tipsOff, billsOff] = await Promise.all([getDict(), aiOff("tips").catch(() => false), gameOff("bills").catch(() => false)]);
  // On wide screens the "main" links also show in the bar; every link is always in the ☰ menu.
  const links = [
    { href: "/#how", label: t.nav.how, main: true },
    ...(tipsOff ? [] : [{ href: "/tips", label: t.nav.tips, main: true }]),
    { href: "/football", label: "Live scores", main: true },
    { href: "/matches", label: t.nav.matches, main: true },
    { href: "/markets", label: "Markets", main: true },
    { href: "/#rewards", label: t.nav.bonuses, main: false },
    { href: "/#agents", label: t.nav.agent, main: false },
    { href: "/legal/responsible-gambling", label: t.nav.responsibly, main: false },
    { href: "/app", label: t.nav.app, main: false },
    { href: "/battle", label: t.nav.battle, main: false },
    { href: "/events", label: "Events & tickets", main: false },
    { href: "/proof", label: t.nav.proof, main: false },
    { href: "/check", label: t.nav.check, main: true },
    { href: "/help", label: t.nav.help, main: true },
  ];
  // Menu links look like the buttons: same height, rounded, one line each.
  const pill = "h-9 flex-none items-center whitespace-nowrap rounded-lg border border-white/15 px-3 text-[13px] font-semibold text-white transition hover:border-orange hover:text-orange";
  return (
    <header className="sticky top-0 z-20 border-b border-white/8 bg-black text-white">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-[clamp(20px,4vw,80px)] py-3.5">
        <Logo className="min-w-0 flex-none" />
        <nav aria-label="Main" className="hidden min-w-0 flex-1 items-center justify-center gap-1.5 overflow-hidden 2xl:flex">
          {links.filter((l) => l.main).map((l) => (
            <Link key={l.href} href={l.href} className={`${pill} inline-flex`}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-none items-center gap-1.5 sm:gap-2">
          <div className="hidden sm:block">
            <LanguageSwitch current={lang} label={t.nav.language} />
          </div>
          {/* Pay Bills: its own button (airtime, data, TV, electricity); visitors are asked to sign in first. */}
          {!billsOff && (
            <Link
              href="/dashboard/bills"
              prefetch={false}
              aria-label="Pay bills: airtime, data, TV and electricity"
              className="inline-flex h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-yellow-300 px-2.5 text-[13px] font-extrabold text-black no-underline hover:bg-yellow-200 sm:px-3"
            >
              <FaBolt aria-hidden />
              <span className="hidden min-[400px]:inline">Pay Bills</span>
            </Link>
          )}
          {/* On phones Sign in sits in the menu, so the header fits. */}
          <span className="hidden sm:contents">
            <ButtonLink href="/sign-in" size="sm" shape="lg" variant="outline-dark" className="border">
              {t.nav.signIn}
            </ButtonLink>
          </span>
          <ButtonLink href="/sign-up" size="sm" shape="lg" className="!px-3 !text-[13px] sm:!px-[18px] sm:!text-sm">
            {t.nav.createAccount}
          </ButtonLink>
          {/* Mobile menu: native disclosure, works without JS */}
          <details data-menu className="group relative">
            <summary
              className="grid size-10 cursor-pointer list-none sm:size-11 place-items-center rounded-lg border border-white/20 [&::-webkit-details-marker]:hidden"
              aria-label={t.nav.menu}
            >
              <FaBars aria-hidden />
            </summary>
            <nav
              aria-label="Mobile"
              className="absolute right-0 top-[calc(100%+8px)] flex w-60 flex-col rounded-lg border border-white/10 bg-black p-2 shadow-float"
            >
              {[...links, { href: "/sign-in", label: t.nav.signIn }].map((l) => (
                <Link key={l.href} href={l.href} className="flex min-h-11 items-center rounded-md px-3 text-sm text-white hover:bg-white/10 hover:text-orange">
                  {l.label}
                </Link>
              ))}
              <div className="mt-1 border-t border-white/10 px-1 pt-2 sm:hidden">
                <LanguageSwitch current={lang} label={t.nav.language} />
              </div>
            </nav>
          </details>
          <MenuCloser />
        </div>
      </div>
    </header>
  );
}
