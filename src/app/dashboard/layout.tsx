import type { Metadata } from "next";
import Link from "next/link";
import { FaBolt, FaRegBell } from "react-icons/fa6";
import { DashboardMobileNav, DashboardSidebar } from "@/components/dashboard/DashboardNav";
import { LivePulse } from "@/components/LivePulse";
import { PairingPrompt } from "@/components/dashboard/PairingPrompt";
import { SupportChat } from "@/components/dashboard/SupportChat";
import { Greeting } from "@/components/dashboard/Greeting";
import { AccountMenu } from "@/components/ui/AccountMenu";
import { initials } from "@/lib/format";
import { requireUser } from "@/server/auth";
import { ttl } from "@/server/appwrite";
import { emailCheckPending } from "@/server/emailverify";
import { EmailCheckBanner } from "@/components/dashboard/EmailCheckBanner";
import { pendingPairingsFor } from "@/server/queries/bank";
import { getHasUnread } from "@/server/queries/dashboard";
import { isAdminRole } from "@/server/rbac";
import { isLite } from "@/server/lite";
import { getDict } from "@/server/lang";
import { menuFor } from "@/lib/i18n/menu";
import { LanguageSwitch } from "@/components/landing/LanguageSwitch";
import { getGameControls } from "@/server/gamecontrols";
import { RealityCheck } from "@/components/dashboard/RealityCheck";
import { realityMinutes } from "@/server/rg";

export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s · Wealthora Bet" },
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  const user = await requireUser();
  const [unread, pairings, lite, { lang, t }, controls, reality] = await Promise.all([getHasUnread(user.id), pendingPairingsFor(user).catch(() => []), isLite(), getDict(), getGameControls().catch(() => ({})), realityMinutes(user.id).catch(() => 60)]);
  // Menu links for features switched off in Admin → Games → Game controls are hidden (their pages are closed too).
  const hidden = Object.entries(controls).filter(([, c]) => (c as { off?: boolean }).off).map(([k]) => k);
  // The "ALL AI" master switch hides every AI feature.
  if (hidden.includes("ai")) hidden.push("assistant", "tips");
  if (hidden.includes("ai") || hidden.includes("tips")) hidden.push("tips-pro", "tip-tracker");
  // The member's chosen language for the menus (the main pages read it too, through lib/i18n/member.ts).
  const labels = menuFor(lang);

  return (
    <div data-lite={lite || undefined} className="flex min-h-dvh bg-page">
      <LivePulse every={lite ? 60_000 : 10_000} />
      <PairingPrompt pairings={pairings} />
      <SupportChat />
      <RealityCheck minutes={reality} />
      <DashboardSidebar labels={labels} hidden={hidden} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-card px-[clamp(16px,3vw,32px)] py-3.5">
          <div className="flex min-w-0 flex-col">
            <Greeting />
            <span className="truncate text-lg font-bold">{user.name}</span>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <LanguageSwitch current={lang} label={t.nav.language} />
            </div>
            {!hidden.includes("bills") && (
              <Link
                prefetch={false}
                href="/dashboard/bills"
                aria-label="Pay bills: airtime, data, TV and electricity"
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-yellow-300 px-3.5 text-sm font-extrabold text-black no-underline hover:bg-yellow-200"
              >
                <FaBolt aria-hidden />
                <span>
                  <span className="sm:hidden">Bills</span>
                  <span className="hidden sm:inline">Pay Bills</span>
                </span>
              </Link>
            )}
            <Link
              prefetch={false}
              href="/dashboard/notifications"
              aria-label={unread ? "Notifications (unread)" : "Notifications"}
              className="relative grid size-10 place-items-center rounded-full border border-line bg-card text-ink hover:text-orange"
            >
              <FaRegBell aria-hidden />
              {unread && <span className="absolute right-[9px] top-2 size-2 rounded-full bg-orange" aria-hidden />}
            </Link>
            <AccountMenu
              initials={initials(user.name)}
              name={user.name}
              email={user.email}
              profileHref="/dashboard/profile"
              settingsHref="/dashboard/settings"
              adminHref={isAdminRole(user.role) ? "/admin" : undefined}
            />
            <DashboardMobileNav labels={labels} hidden={hidden} />
          </div>
        </header>
        {(await ttl(`ecp:${user.id}`, 60_000, () => emailCheckPending(user.id)).catch(() => false)) && <EmailCheckBanner email={user.email} />}
        <main className="flex w-full max-w-[1280px] flex-col gap-6 p-[clamp(16px,3vw,32px)] pb-24 lg:pb-8">{children}</main>
      </div>
    </div>
  );
}
