"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FaArrowRightFromBracket, FaBars, FaChevronDown, FaDownload, FaGear, FaMagnifyingGlass, FaRegCalendar, FaRegUser, FaXmark } from "react-icons/fa6";
import { signOut } from "@/app/actions/auth";
import { buttonClasses } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/components/ui/cn";
import { activeSlug, adminNav, findNav } from "@/lib/nav";

const BASE = "/admin";
const href = (slug: string) => (slug ? `${BASE}/${slug}` : BASE);
const RANGES = [7, 30, 90] as const;

export type AdminShellProps = {
  admin: { name: string; email: string; initials: string; roleLabel: string };
  /** Section slugs this admin's role may open. */
  allowed: string[];
  badges: Record<string, number>;
  healthIssues: number;
  canExport: boolean;
  refreshedAt: string;
  children: ReactNode;
};

export function AdminShell({ admin, allowed, badges, healthIssues, canExport, refreshedAt, children }: AdminShellProps) {
  const pathname = usePathname();
  const params = useSearchParams();
  const active = activeSlug(pathname, BASE);
  const title = active === "search" ? "Search" : (findNav(adminNav, active)?.label ?? "Overview");
  const days = RANGES.find((d) => String(d) === params.get("days")) ?? 30;
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const allowedSet = new Set(allowed);
  const items = adminNav.filter((n) => allowedSet.has(n.slug));

  // ⌘K / Ctrl+K focuses global search; Escape closes the mobile sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh bg-page">
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 h-dvh w-[236px] flex-none flex-col gap-5 bg-gray-950 px-3 py-5 text-white lg:sticky lg:top-0 lg:flex",
          open ? "flex" : "hidden",
        )}
      >
        <div className="flex items-center justify-between px-2">
          <Logo href="/admin" size={30} subLabel="Admin Centre" />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid size-11 place-items-center text-lg text-gray-400 lg:hidden">
            <FaXmark aria-hidden />
          </button>
        </div>
        <nav aria-label="Admin" className="flex flex-col gap-px overflow-y-auto">
          {items.map((n) => {
            const on = n.slug === active;
            const badge = badges[n.slug];
            return (
              <Link
                key={n.slug}
                prefetch={false}
                href={href(n.slug)}
                onClick={() => setOpen(false)}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex min-h-9 items-center gap-[11px] rounded-md px-2.5 py-2 text-[13px] font-medium hover:text-orange",
                  on ? "bg-orange/14 text-orange" : "text-gray-300",
                )}
              >
                <span className="w-4 text-center text-[13px]" aria-hidden>
                  {n.icon}
                </span>
                <span className="flex-1">{n.label}</span>
                {badge ? (
                  <span className="text-[11px] font-bold text-orange" aria-label={`${badge} pending`}>
                    {badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center gap-3.5 border-b border-line bg-card px-[clamp(16px,2.5vw,28px)] py-3">
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
            aria-expanded={open}
            className="grid size-10 flex-none place-items-center rounded-lg border border-line bg-card text-ink lg:hidden"
          >
            <FaBars aria-hidden />
          </button>
          <form role="search" action="/admin/search" className="flex h-10 min-w-0 max-w-[520px] flex-1 items-center gap-2.5 rounded-xl border border-line bg-field px-3.5 text-sm text-muted">
            <FaMagnifyingGlass className="flex-none" aria-hidden />
            <input
              ref={searchRef}
              type="search"
              name="q"
              aria-label="Search"
              defaultValue={active === "search" ? (params.get("q") ?? "") : ""}
              placeholder="Search users, transactions, KYC, tickets…"
              className="min-w-0 flex-1 bg-transparent text-ink placeholder:text-muted focus:outline-none"
            />
            <kbd className="hidden rounded-sm border border-line bg-card px-1.5 py-px font-sans text-[11px] sm:inline">⌘K</kbd>
          </form>
          <div className="ml-auto flex items-center gap-2.5">
            {healthIssues === 0 ? (
              <span className="hidden items-center gap-1.5 rounded-full bg-success-tint px-2.5 py-[5px] text-xs font-semibold text-success md:flex">
                <span className="size-[7px] rounded-full bg-success" aria-hidden />
                All systems normal
              </span>
            ) : (
              <Link
                prefetch={false}
                href="/admin/system-health"
                className="hidden items-center gap-1.5 rounded-full bg-orange-tint px-2.5 py-[5px] text-xs font-semibold text-warning hover:text-warning md:flex"
              >
                <span className="size-[7px] rounded-full bg-warning-dot" aria-hidden />
                {healthIssues} service{healthIssues > 1 ? "s" : ""} need attention
              </Link>
            )}
            <details className="relative">
              <summary
                aria-label="Account menu"
                title={`${admin.name} · ${admin.roleLabel}`}
                className="grid size-9 flex-none cursor-pointer list-none place-items-center rounded-full bg-blue text-[13px] font-bold text-white [&::-webkit-details-marker]:hidden"
              >
                {admin.initials}
              </summary>
              <div className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-60 flex-col rounded-lg border border-line bg-card p-1.5 shadow-card">
                <div className="flex flex-col border-b border-line px-3 pb-2.5 pt-1.5">
                  <span className="truncate text-sm font-bold">{admin.name}</span>
                  <span className="truncate text-xs text-muted">
                    {admin.roleLabel} · {admin.email}
                  </span>
                </div>
                <Link prefetch={false} href="/dashboard" className="flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-ink hover:bg-page hover:text-orange">
                  <FaRegUser aria-hidden />
                  My dashboard
                </Link>
                <Link prefetch={false} href="/dashboard/settings" className="flex min-h-11 items-center gap-2.5 rounded-md px-3 text-sm font-medium text-ink hover:bg-page hover:text-orange">
                  <FaGear aria-hidden />
                  Change password
                </Link>
                <form action={signOut}>
                  <button type="submit" className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-sm font-medium text-ink hover:bg-page hover:text-orange">
                    <FaArrowRightFromBracket aria-hidden />
                    Sign out
                  </button>
                </form>
              </div>
            </details>
          </div>
        </header>

        <main className="flex w-full max-w-[1440px] flex-col gap-5 p-[clamp(16px,2.5vw,28px)]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h1 className="m-0 text-2xl font-extrabold">{title}</h1>
              <span className="text-[13px] text-muted">
                Live · last refreshed {refreshedAt} · {admin.roleLabel}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <details className="relative">
                <summary
                  className={cn(
                    buttonClasses({ variant: "outline", shape: "lg", size: "sm" }),
                    "cursor-pointer list-none gap-2 text-[13px] font-semibold hover:scale-100 [&::-webkit-details-marker]:hidden",
                  )}
                >
                  <FaRegCalendar aria-hidden />
                  Last {days} days
                  <FaChevronDown className="text-[10px]" aria-hidden />
                </summary>
                <div className="absolute right-0 top-[calc(100%+6px)] z-30 flex w-40 flex-col rounded-lg border border-line bg-card p-1.5 shadow-card">
                  {RANGES.map((d) => (
                    <Link
                      key={d}
                      href={`${pathname}?days=${d}`}
                      className={cn("flex min-h-10 items-center rounded-md px-3 text-sm font-medium hover:bg-page", d === days ? "text-orange" : "text-ink")}
                    >
                      Last {d} days
                    </Link>
                  ))}
                </div>
              </details>
              {canExport && (
                <a href={`/admin/export?days=${days}`} className={buttonClasses({ shape: "lg", size: "sm" })} download>
                  <FaDownload aria-hidden />
                  Export
                </a>
              )}
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
