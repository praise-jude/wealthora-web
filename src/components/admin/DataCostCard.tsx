import Link from "next/link";
import { FaDatabase } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";

const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-US")}`;

/**
 * Is AI Tips Pro paying for the data? This month's Pro income (naira) against the monthly cost of the paid data feeds, how much is
 * covered, and how many more monthly Pro plans would cover the rest at today's price.
 */
export function DataCostCard({ income, sold, members, cost, monthPrice }: { income: number; sold: number; members: number; cost: number; monthPrice: number }) {
  if (cost <= 0) return null;
  const pct = Math.min(100, Math.round((income / cost) * 100));
  const short = Math.max(0, cost - income);
  const more = monthPrice > 0 ? Math.ceil(short / monthPrice) : null;
  const covered = income >= cost;
  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <FaDatabase aria-hidden className="text-orange" /> Is Pro paying for the data?
        </CardTitle>
        <StatusBadge tone={covered ? "success" : pct >= 50 ? "warning" : "danger"}>{covered ? "Covered this month" : `${pct}% covered`}</StatusBadge>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,150px),1fr))] gap-3 text-sm">
        <span className="flex flex-col">
          <span className="text-xs text-muted">AI Tips Pro income this month</span>
          <strong className="text-lg">{naira(income)}</strong>
          <span className="text-xs text-muted">{sold} plan{sold === 1 ? "" : "s"} sold · {members} member{members === 1 ? "" : "s"} on Pro now</span>
        </span>
        <span className="flex flex-col">
          <span className="text-xs text-muted">Paid data feeds</span>
          <strong className="text-lg">{naira(cost)}</strong>
          <span className="text-xs text-muted">per month</span>
        </span>
        <span className="flex flex-col">
          <span className="text-xs text-muted">{covered ? "Left over" : "Still to cover"}</span>
          <strong className={`text-lg ${covered ? "text-success" : "text-danger"}`}>{naira(Math.abs(income - cost))}</strong>
          <span className="text-xs text-muted">{covered ? "after the data is paid" : more !== null ? `about ${more} more monthly Pro plan${more === 1 ? "" : "s"} at ${naira(monthPrice)}` : "monthly Pro isn't on sale"}</span>
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Data cost covered by Pro income">
        <div className={`h-full rounded-full ${covered ? "bg-success" : "bg-orange"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted">
        Change the data cost or the Pro prices in <Link href="/admin/settings">Settings → Business</Link>. If Pro doesn&apos;t cover it, cancelling the paid feed keeps everything working except goal scorers, cards and line-ups.
      </span>
    </Card>
  );
}
