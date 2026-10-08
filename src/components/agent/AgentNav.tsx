"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

const tabs = [
  { href: "/agent", label: "Overview" },
  { href: "/agent/customers", label: "Customers" },
  { href: "/agent/bet", label: "Place bet" },
  { href: "/agent/cash", label: "Pay cash" },
  { href: "/agent/sales", label: "Sales" },
  { href: "/agent/commission", label: "Commission" },
  { href: "/check", label: "Check ticket" },
];

/** The Agent area's own tab bar. */
export function AgentNav() {
  const path = usePathname();
  return (
    <nav aria-label="Agent" className="flex gap-1 overflow-x-auto border-b border-line bg-card px-[clamp(12px,3vw,32px)] print:hidden">
      {tabs.map((t) => {
        const on = t.href === "/agent" ? path === "/agent" : path.startsWith(t.href);
        return (
          <Link key={t.href} prefetch={false} href={t.href} aria-current={on ? "page" : undefined} className={cn("flex min-h-12 flex-none items-center border-b-2 px-3.5 text-sm font-semibold", on ? "border-orange text-orange" : "border-transparent text-body hover:text-ink")}>
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
