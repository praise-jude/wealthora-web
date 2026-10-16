"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FaEllipsis, FaXmark } from "react-icons/fa6";
import { Logo } from "@/components/ui/Logo";
import { cn } from "@/components/ui/cn";
import { activeSlug, userBottomNav, userDrawerNav, userNav } from "@/lib/nav";

const BASE = "/dashboard";
const href = (slug: string) => (slug ? `${BASE}/${slug}` : BASE);

/**
 * Start loading a page as soon as the pointer is over its link or a finger touches it, so the tap opens it at once. (Loading
 * every one of the ~25 menu pages up front would waste members' data; the 5 bottom-bar pages load up front.)
 */
function useWarm() {
  const router = useRouter();
  return (to: string) => ({ onMouseEnter: () => router.prefetch(to), onFocus: () => router.prefetch(to), onTouchStart: () => router.prefetch(to) });
}

/** ≥1024px: sticky black sidebar with all 12 items. */
/** Menu text in the member's language, by slug (English when missing). */
type Labels = Record<string, string>;
const say = (labels: Labels | undefined, slug: string, fallback: string) => labels?.[slug] ?? fallback;

export function DashboardSidebar({ labels, hidden = [] }: { labels?: Labels; hidden?: string[] }) {
  const warm = useWarm();
  const active = activeSlug(usePathname(), BASE);
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] flex-none flex-col gap-7 bg-black px-4 py-6 text-white lg:flex">
      <Logo size={32} className="px-2" />
      <nav aria-label="Dashboard" className="flex flex-col gap-0.5 overflow-y-auto">
        {userNav.filter((n) => !hidden.includes(n.slug)).map((n) => {
          const on = n.slug === active;
          return (
            <Link
              key={n.slug}
              prefetch={false}
              href={href(n.slug)}
              {...warm(href(n.slug))}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium hover:text-orange",
                on ? "bg-orange/14 text-orange" : "text-gray-300",
              )}
            >
              <span className="w-[18px] text-center" aria-hidden>
                {n.icon}
              </span>
              {say(labels, n.slug, n.label)}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}

/** <1024px: fixed bottom tabs plus a "More" button that opens the secondary-items drawer. */
export function DashboardMobileNav({ labels, hidden = [] }: { labels?: Labels; hidden?: string[] }) {
  const warm = useWarm();
  const pathname = usePathname();
  const active = activeSlug(pathname, BASE);
  const [open, setOpen] = useState(false);

  // Close the drawer on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="More menu"
        aria-expanded={open}
        className="grid size-10 place-items-center rounded-full border border-line bg-card text-ink lg:hidden"
      >
        <FaEllipsis aria-hidden />
      </button>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="More">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close menu" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-[min(300px,85vw)] flex-col gap-6 bg-black px-4 py-6 pb-[calc(24px+env(safe-area-inset-bottom))] text-white">
            <div className="flex items-center justify-between">
              <Logo size={32} className="px-2" />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="grid size-11 place-items-center text-lg text-gray-400">
                <FaXmark aria-hidden />
              </button>
            </div>
            <nav aria-label="More" className="flex flex-col gap-0.5 overflow-y-auto">
              {userDrawerNav.filter((n) => !hidden.includes(n.slug)).map((n) => {
                const on = n.slug === active;
                return (
                  <Link
                    key={n.slug}
                    prefetch={false}
                    href={href(n.slug)}
                    {...warm(href(n.slug))}
                    onClick={() => setOpen(false)}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:text-orange",
                      on ? "bg-orange/14 text-orange" : "text-gray-300",
                    )}
                  >
                    <span className="w-[18px] text-center" aria-hidden>
                      {n.icon}
                    </span>
                    {say(labels, n.slug, n.label)}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card px-1 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden"
      >
        {userBottomNav.map((n) => {
          const on = n.slug === active;
          return (
            <Link
              key={n.slug}
              href={href(n.slug)}
              aria-current={on ? "page" : undefined}
              className={cn("flex min-h-[52px] flex-col items-center justify-center gap-1 text-[11px] font-semibold", on ? "text-orange" : "text-muted")}
            >
              <span className="text-lg" aria-hidden>
                {n.icon}
              </span>
              {say(labels, n.slug || "home", n.label)}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
