import type { Metadata } from "next";
import Link from "next/link";
import { PropertyQuickActions } from "@/components/admin/PropertyQuickActions";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatusBadge, type Tone } from "@/components/ui/StatusBadge";
import { formatMoney } from "@/lib/format";
import { PROPERTY_STATUSES } from "@/lib/properties";
import { requireAdmin } from "@/server/auth";
import { listPropertiesAdmin } from "@/server/queries/propertiesAdmin";

export const metadata: Metadata = { title: "Properties" };

const tone: Record<string, Tone> = { draft: "neutral", opening_soon: "info", funding: "success", funded: "warning", closed: "neutral" };

export default async function AdminPropertiesPage() {
  await requireAdmin("properties.manage");
  const rows = await listPropertiesAdmin();
  const live = rows.filter((r) => r.status !== "draft").length;

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-lg font-extrabold">
            {rows.length} listing{rows.length === 1 ? "" : "s"}
          </h2>
          <p className="m-0 text-sm text-muted">{live} published · the first three featured, published listings appear on the landing page.</p>
        </div>
        <ButtonLink href="/admin/properties/new" size="sm" shape="lg">
          + New property
        </ButtonLink>
      </Card>

      <Card className="flex flex-col p-5">
        {rows.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">No listings yet. Create the first one.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {rows.map((r) => {
              const pct = r.totalUnits ? Math.floor((r.unitsSold / r.totalUnits) * 100) : 0;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line-soft py-3.5 first:border-t-0">
                  <div className="flex min-w-0 flex-1 basis-60 flex-col gap-0.5">
                    <Link prefetch={false} href={`/admin/properties/${r.id}`} className="truncate text-sm font-bold">
                      {r.name}
                    </Link>
                    <span className="truncate text-xs text-muted">
                      {r.location} · {r.type}
                    </span>
                  </div>
                  <div className="flex w-44 flex-none flex-col gap-0.5 text-xs text-muted max-sm:w-full">
                    <span>
                      {pct}% funded · {r.unitsSold.toLocaleString("en-US")}/{r.totalUnits.toLocaleString("en-US")} units
                    </span>
                    <span>
                      From {formatMoney(r.minimum, r.currency)} · {r.targetPct}% target
                    </span>
                  </div>
                  <div className="flex flex-none flex-wrap items-center gap-2">
                    <StatusBadge tone={tone[r.status] ?? "neutral"}>{PROPERTY_STATUSES.find(([v]) => v === r.status)?.[1].replace(" (hidden)", "") ?? r.status}</StatusBadge>
                    {r.featured && <StatusBadge tone="info">Featured</StatusBadge>}
                  </div>
                  <PropertyQuickActions id={r.id} status={r.status} featured={r.featured} />
                  <Link prefetch={false} href={`/admin/properties/${r.id}`} className="text-xs font-semibold">
                    Edit →
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
