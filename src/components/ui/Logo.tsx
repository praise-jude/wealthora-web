import Link from "next/link";
import { cn } from "./cn";

/** Temporary logo: orange "W" tile + wordmark. Replace with the final logo asset. */
export function Logo({
  href = "/",
  size = 34,
  subLabel,
  className,
}: {
  href?: string;
  size?: number;
  subLabel?: string;
  className?: string;
}) {
  return (
    <Link prefetch={false} href={href} className={cn("flex items-center gap-2.5 text-white hover:text-white", className)} aria-label="Wealthora home">
      <span
        className="grid flex-none place-items-center rounded-lg bg-orange font-extrabold text-white"
        style={{ width: size, height: size }}
        aria-hidden
      >
        W
      </span>
      <span className="flex flex-col leading-tight">
        <span className={cn("font-extrabold", subLabel ? "text-sm tracking-[.12em]" : "text-[17px] tracking-[.14em]")}>
          WEALTHORA
        </span>
        {subLabel && <span className="text-[11px] font-semibold text-orange">{subLabel}</span>}
      </span>
    </Link>
  );
}
