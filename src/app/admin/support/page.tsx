import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { requireAdmin } from "@/server/auth";
import { adminTickets } from "@/server/queries/support";

export const metadata: Metadata = { title: "Support" };

const filters = [
  ["open", "Waiting for us"],
  ["answered", "Answered"],
  ["closed", "Closed"],
  ["all", "All"],
] as const;

export default async function AdminSupportPage({ searchParams }: PageProps<"/admin/support">) {
  await requireAdmin("support.manage");
  const sp = await searchParams;
  const filter = filters.some(([v]) => v === sp.filter) ? (sp.filter as "open" | "answered" | "closed" | "all") : "open";
  const rows = await adminTickets(filter);

  return (
    <Card className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
        {filters.map(([v, l]) => (
          <Link
            key={v}
            prefetch={false}
            href={`/admin/support?filter=${v}`}
            aria-current={filter === v ? "true" : undefined}
            className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", filter === v ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
          >
            {l}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="m-0 py-6 text-center text-sm text-muted">{filter === "open" ? "Nothing is waiting for a reply. Nice." : "No requests here."}</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map((t) => (
            <li key={t.id} className="border-t border-line-soft first:border-t-0">
              <Link prefetch={false} href={`/admin/support/${t.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-ink hover:text-ink">
                <div className="flex min-w-0 flex-1 basis-60 flex-col">
                  <span className="truncate text-sm font-semibold">{t.subject}</span>
                  <span className="truncate text-xs text-muted">
                    {t.member} · {t.email} · {t.category}
                  </span>
                </div>
                <span className="text-xs text-muted">{t.updated}</span>
                <StatusBadge tone={t.status === "closed" ? "neutral" : t.status === "answered" ? "success" : "warning"}>{t.status === "closed" ? "Closed" : t.status === "answered" ? "Answered" : "Open"}</StatusBadge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
