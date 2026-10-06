import type { Metadata } from "next";
import Link from "next/link";
import { FlagReview, RunChecksButton } from "@/components/admin/FraudControls";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/components/ui/cn";
import { requireAdmin } from "@/server/auth";
import { listFlags } from "@/server/queries/adminMisc";

export const metadata: Metadata = { title: "Fraud" };

const filters = [
  ["open", "To review"],
  ["confirmed", "Confirmed"],
  ["dismissed", "Dismissed"],
  ["all", "All"],
] as const;

export default async function AdminFraudPage({ searchParams }: PageProps<"/admin/fraud">) {
  await requireAdmin("fraud.review");
  const sp = await searchParams;
  const filter = filters.some(([v]) => v === sp.filter) ? (sp.filter as "open" | "confirmed" | "dismissed" | "all") : "open";
  const flags = await listFlags(filter);

  return (
    <>
      <Card className="flex flex-col gap-3 p-5">
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          Alerts are signals, not verdicts: several people can share a home, office or mobile network. Check the account, then confirm or dismiss with a note. The checks look for accounts sharing a sign-in address, a referrer and the person they referred signing in from the same address, very high win rates, winning live bets, and money deposited then withdrawn with little
          betting. An ID already used on another account is flagged the moment it is submitted.
        </p>
        <RunChecksButton />
      </Card>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter">
          {filters.map(([v, l]) => (
            <Link
              key={v}
              prefetch={false}
              href={`/admin/fraud?filter=${v}`}
              aria-current={filter === v ? "true" : undefined}
              className={cn("inline-flex min-h-9 items-center rounded-full border px-3.5 text-sm font-semibold", filter === v ? "border-orange bg-orange-tint text-ink hover:text-ink" : "border-line text-muted hover:text-ink")}
            >
              {l}
            </Link>
          ))}
        </div>
        {flags.length === 0 ? (
          <p className="m-0 py-6 text-center text-sm text-muted">{filter === "open" ? "No alerts waiting. Run the checks to look for new signals." : "Nothing here."}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {flags.map((f) => (
              <li key={f.id} className="flex flex-col gap-2 border-t border-line-soft py-3.5 first:border-t-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <StatusBadge tone={f.status === "open" ? "warning" : f.status === "confirmed" ? "danger" : "neutral"}>{f.kind.replaceAll("_", " ")}</StatusBadge>
                  <span className="min-w-0 flex-1 basis-60 text-sm">{f.detail}</span>
                  <span className="text-xs text-muted">{f.when}</span>
                </div>
                {f.userId && (
                  <span className="text-xs text-muted">
                    Account:{" "}
                    <Link prefetch={false} href={`/admin/users/${f.userId}`}>
                      {f.member}
                    </Link>{" "}
                    · {f.email}
                  </span>
                )}
                {f.status === "open" ? <FlagReview id={f.id} /> : f.note && <span className="text-xs text-body">Note: {f.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
