import Link from "next/link";
import { FaBars } from "react-icons/fa6";
import { LanguageSwitch } from "@/components/landing/LanguageSwitch";
import { ButtonLink } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { getDict } from "@/server/lang";

export async function SiteHeader() {
  const { lang, t } = await getDict();
  const links = [
    { href: "/#how", label: t.nav.how },
    { href: "/#matches", label: t.nav.matches },
    { href: "/#rewards", label: t.nav.bonuses },
    { href: "/#agents", label: t.nav.agent },
    { href: "/legal/responsible-gambling", label: t.nav.responsibly },
    { href: "/check", label: t.nav.check },
    { href: "/help", label: t.nav.help },
  ];
  // Menu links look like the buttons: same height, rounded, one line each.
  const pill = "inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-white/15 px-3 text-[13px] font-semibold text-white transition hover:border-orange hover:text-orange";
  return (
    <header className="sticky top-0 z-20 border-b border-white/8 bg-black text-white">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-4 px-[clamp(20px,4vw,80px)] py-3.5">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1.5 xl:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={pill}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden sm:block">
            <LanguageSwitch current={lang} label={t.nav.language} />
          </div>
          {/* On phones Sign in sits in the menu, so the header fits. */}
          <span className="hidden sm:contents">
            <ButtonLink href="/sign-in" size="sm" shape="lg" variant="outline-dark" className="border">
              {t.nav.signIn}
            </ButtonLink>
          </span>
          <ButtonLink href="/sign-up" size="sm" shape="lg">
            {t.nav.createAccount}
          </ButtonLink>
          {/* Mobile menu: native disclosure, works without JS */}
          <details className="group relative xl:hidden">
            <summary
              className="grid size-11 cursor-pointer list-none place-items-center rounded-lg border border-white/20 [&::-webkit-details-marker]:hidden"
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
        </div>
      </div>
    </header>
  );
}
