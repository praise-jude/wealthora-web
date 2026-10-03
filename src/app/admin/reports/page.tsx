import type { Metadata } from "next";
import { FaDownload } from "react-icons/fa6";
import { Card, CardTitle } from "@/components/ui/Card";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Reports" };

const reports = [
  ["ledger", "Every money movement", "Deposits, investments, payouts, withdrawals and rewards, with references."],
  ["withdrawals", "Withdrawals", "All requests with status, risk and the reason for each decision."],
  ["investments", "Investments", "Every holding with what was paid and its current value."],
  ["members", "Members", "Names, emails, roles and sign-up dates (no passwords, ever)."],
  ["support", "Support requests", "Who asked what and where it stands."],
] as const;
const periods = [
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["365", "Last year"],
  ["", "All time"],
] as const;

export default async function AdminReportsPage() {
  await requireAdmin("reports.export");
  return (
    <>
      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>Download a report (CSV)</CardTitle>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">Opens in Excel or Google Sheets. Every download is recorded in the audit log. For the dashboard summary, use Export on the Overview page.</p>
      </Card>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,340px),1fr))] gap-4">
        {reports.map(([type, title, body]) => (
          <Card key={type} className="flex flex-col gap-3 p-5">
            <h3 className="m-0 text-base font-bold">{title}</h3>
            <p className="m-0 text-sm text-body">{body}</p>
            <div className="flex flex-wrap gap-2">
              {periods.map(([d, l]) => (
                <a
                  key={l}
                  href={`/admin/reports/export?type=${type}${d ? `&days=${d}` : ""}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line px-3 text-xs font-semibold text-ink hover:border-orange hover:text-orange"
                >
                  <FaDownload aria-hidden /> {l}
                </a>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
