import Link from "next/link";
import { FaArrowRightFromBracket, FaGear, FaRegUser, FaUserShield } from "react-icons/fa6";
import { signOut } from "@/app/actions/auth";
import { cn } from "./cn";

/** Avatar with a native disclosure menu: profile, admin link (for admins), sign out. */
export function AccountMenu({
  initials,
  name,
  email,
  profileHref,
  settingsHref,
  adminHref,
  dashboardHref,
  size = 40,
}: {
  initials: string;
  name: string;
  email: string;
  profileHref?: string;
  settingsHref?: string;
  adminHref?: string;
  dashboardHref?: string;
  size?: 36 | 40;
}) {
  const item = "flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium text-ink hover:bg-page hover:text-orange";
  return (
    <details className="relative">
      <summary
        aria-label="Account menu"
        className={cn(
          "grid cursor-pointer list-none place-items-center rounded-full bg-blue font-bold text-white [&::-webkit-details-marker]:hidden",
          size === 40 ? "size-10 text-sm" : "size-9 text-[13px]",
        )}
      >
        {initials}
      </summary>
      <div className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-60 flex-col rounded-lg border border-line bg-card p-1.5 shadow-card">
        <div className="flex flex-col border-b border-line px-3 pb-2.5 pt-1.5">
          <span className="truncate text-sm font-bold">{name}</span>
          <span className="truncate text-xs text-muted">{email}</span>
        </div>
        {profileHref && (
          <Link href={profileHref} className={item}>
            <FaRegUser aria-hidden />
            Profile
          </Link>
        )}
        {settingsHref && (
          <Link prefetch={false} href={settingsHref} className={item}>
            <FaGear aria-hidden />
            Settings
          </Link>
        )}
        {dashboardHref && (
          <Link href={dashboardHref} className={item}>
            <FaRegUser aria-hidden />
            My dashboard
          </Link>
        )}
        {adminHref && (
          <Link href={adminHref} className={item}>
            <FaUserShield aria-hidden />
            Admin Centre
          </Link>
        )}
        <form action={signOut}>
          <button type="submit" className={item}>
            <FaArrowRightFromBracket aria-hidden />
            Sign out
          </button>
        </form>
      </div>
    </details>
  );
}
