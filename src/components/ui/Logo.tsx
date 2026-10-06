import Link from "next/link";
import { cn } from "./cn";

/**
 * Wealthora Bet logo: the gold mark (public/images/logo-mark-sm.webp) next to the live "WEALTHORA BET" wordmark.
 * Designed for dark backgrounds (header, sidebars, footer). The mark is a plain image so it never blocks text selection or a11y.
 */
export function Logo({
  href = "/",
  size = 38,
  subLabel,
  className,
}: {
  href?: string;
  size?: number;
  subLabel?: string;
  className?: string;
}) {
  return (
    <Link prefetch={false} href={href} className={cn("flex items-center gap-2.5 text-white hover:text-white", className)} aria-label="Wealthora Bet home">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/images/logo-mark-sm.webp" alt="" width={size} height={size} className="flex-none drop-shadow-[0_0_8px_rgba(255,190,40,.25)]" style={{ width: size, height: size }} aria-hidden />
      <span className="flex flex-col leading-tight">
        <span className={cn("font-extrabold", subLabel ? "text-sm tracking-[.12em]" : "text-[17px] tracking-[.14em]")}>
          WEALTHORA <span className="text-orange">BET</span>
        </span>
        {subLabel && <span className="text-[11px] font-semibold text-orange">{subLabel}</span>}
      </span>
    </Link>
  );
}
