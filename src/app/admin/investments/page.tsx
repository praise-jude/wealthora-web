import type { Metadata } from "next";
import Link from "next/link";
import { HoldingActions } from "@/components/admin/HoldingActions";
import { Card, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { formatMoney } from "@/lib/format";
import { requireAdmin } from "@/server/auth";
import { investmentsOverview } from "@/server/queries/investmentsAdmin";
import { can } from "@/server/rbac";

export const metadata: Metadata = { title: "Investments" };

const filters = [
  ["active", "Active"],
  ["closed", "Settled"],
  ["all", "All"],
] as const;

export default async function AdminInvestmentsPage({ searchParams }: PageProps<"/admin/investments">) {
  const admin = await requireAdmin("investments.read");
  const sp = await searchParams;
  const filter = filters.some(([v]) => v === sp.filter) ? (sp.filter as "active" | "closed" | "all") : "active";
  const { totals, byProperty, rows } = await investmentsOverview(filter);
  const manage = can(admin.role, "investments.manage");

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <span className="text-sm text-body">Want to see how a percentage builds up over days, months or a year?</span>
        <Link prefetch={false} href="/admin/investments/simulator" className="rounded-lg bg-orange px-4 py-2 text-sm font-bold text-white hover:bg-blue hover:text-white">
          Open the percentage simulator
        </Link>
      </Card>
      <section aria-label="Summary" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,190px),1fr))] gap-3">
        {[
          ["Active holdings", totals.holdings.toLocaleString("en-US")],
          ["Investors", totals.investors.toLocaleString("en-US")],
          ["Invested", formatMoney(totals.paid)],
          ["Current value", formatMoney(totals.value)],
          ["Return so far", totals.paid ? `${totals.value >= totals.paid ? "+" : ""}${(((totals.value - totals.paid) / totals.paid) * 100).toFixed(2)}%` : "—"],
        ].map(([k, v]) => (
          <Card key={k} className="flex flex-col gap-1 p-4">
            <span className="text-xs text-muted">{k}</span>
            <span className="text-[22px] font-extrabold">{v}</span>
          </Card>
        ))}
      </section>

      {byProperty.length > 0 && (
        <Card className="flex flex-col gap-2 p-5">
          <CardTitle>By property</CardTitle>
          <ul className="m-0 list-none p-0">
            {byProperty.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line-soft py-2.5 text-sm first:border-t-0">
                <Link prefetch={false} href={`/admin/properties/${p.id}`} className="min-w-0 flex-1 basis-48 truncate font-semibold">
                  {p.name}
                </Link>
                <span className="text-xs text-muted">{p.holders} holding{p.holders === 1 ? "" : "s"}</span>
                <span className="w-32 text-right text-xs text-muted">paid {formatMoney(p.paid)}</span>
                <span className="w-32 text-right font-bold">{formatMoney(p.value)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
          {filters.map(([v, l]) => (
            <Link
              key={v}
              prefetch={false}
              href={`/admin/investments?filter=${v}`}
              aria-current={filter === v ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", filter === v ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {l}
            </Link>
          ))}
        </div>
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No holdings here yet. They appear as members invest.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-start gap-x-5 gap-y-2 border-t border-line-soft py-3.5 first:border-t-0">
                <div className="flex min-w-0 flex-1 basis-56 flex-col">
                  <span className="truncate text-sm font-bold">{r.property}</span>
                  <span className="truncate text-xs text-muted">
                    {r.member} · {r.email} · {r.units.toLocaleString("en-US")} units · {r.date}
                  </span>
                </div>
                <div className="flex w-36 flex-col text-right text-sm max-sm:w-auto">
                  <span className="font-bold">{formatMoney(r.value)}</span>
                  <span className="text-xs text-muted">paid {formatMoney(r.paid)}</span>
                  {r.status === "active" && r.paid > 0 && <span className={`text-xs font-semibold ${r.value < r.paid ? "text-danger" : "text-success"}`}>{r.value >= r.paid ? "+" : ""}{(((r.value - r.paid) / r.paid) * 100).toFixed(2)}%</span>}
                </div>
                <StatusBadge tone={r.status === "active" ? "success" : "neutral"}>{r.status === "active" ? "Active" : "Settled"}</StatusBadge>
                {manage && r.status === "active" && <HoldingActions id={r.id} value={r.value} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
