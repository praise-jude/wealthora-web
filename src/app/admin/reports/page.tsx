import type { Metadata } from "next";
import { FaDownload } from "react-icons/fa6";
import Link from "next/link";
import { PnlChart } from "@/components/admin/PnlChart";
import { Card, CardTitle } from "@/components/ui/Card";
import { formatMoney } from "@/lib/format";
import { realExposure } from "@/server/betting";
import { profitAndLoss } from "@/server/queries/pnl";
import { requireAdmin } from "@/server/auth";

export const metadata: Metadata = { title: "Reports" };

const ngn = (kobo: number) => formatMoney(kobo / 100);
const ranges = [7, 30, 90, 365] as const;

const reports = [
  ["pnl", "Profit and loss by day", "Stakes, payouts, what you kept, rewards, agent commission, deposits and withdrawals for each day."],
  ["ledger", "Every money movement", "Deposits, bet stakes, winnings, withdrawals and rewards, with references."],
  ["withdrawals", "Withdrawals", "All requests with status, risk and the reason for each decision."],
  ["bets", "Bets", "Every bet with its stake, odds, result and payout, real and demo."],
  ["members", "Members", "Names, emails, roles and sign-up dates (no passwords, ever)."],
  ["support", "Support requests", "Who asked what and where it stands."],
] as const;
const periods = [
  ["30", "Last 30 days"],
  ["90", "Last 90 days"],
  ["365", "Last year"],
  ["", "All time"],
] as const;

export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  await requireAdmin("reports.export");
  const asked = Number((await searchParams).days);
  const days = (ranges as readonly number[]).includes(asked) ? asked : 30;
  const [p, exposure] = await Promise.all([profitAndLoss(days), realExposure()]);
  const t = p.totals;
  const tiles: [string, string, string][] = [
    ["Stakes", ngn(t.stakes), `${t.bets} real-money bet${t.bets === 1 ? "" : "s"}`],
    ["Paid out", ngn(t.payouts), "Winnings, cash-outs and refunds"],
    ["Kept", ngn(t.kept), t.margin === null ? "No stakes yet" : `${(t.margin * 100).toFixed(1)}% of stakes`],
    ["Rewards and commission", ngn(t.rewards + t.commission), `Rewards ${ngn(t.rewards)} · agents ${ngn(t.commission)}`],
    ["Net", ngn(t.net), "Kept, less rewards and commission"],
    ["Deposits", ngn(t.deposits), `Withdrawals paid ${ngn(t.withdrawals)}`],
  ];
  return (
    <>
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle>Profit and loss</CardTitle>
          <nav aria-label="Period" className="flex flex-wrap gap-1.5">
            {ranges.map((d) => (
              <Link
                key={d}
                href={`/admin/reports?days=${d}`}
                aria-current={d === days ? "page" : undefined}
                className={`inline-flex h-8 items-center rounded-md border px-3 text-xs font-semibold no-underline ${d === days ? "border-orange bg-orange text-white" : "border-line text-ink hover:border-orange hover:text-orange"}`}
              >
                {d === 365 ? "1 year" : `${d} days`}
              </Link>
            ))}
          </nav>
        </div>
        <p className="m-0 text-sm text-body">Real money only; demo play money is never counted. Days are Nigeria time.</p>
        <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,180px),1fr))] gap-3">
          {tiles.map(([label, value, note]) => (
            <div key={label} className="flex flex-col gap-0.5 rounded-lg bg-field p-4">
              <span className="text-xs text-muted">{label}</span>
              <span className="text-xl font-extrabold tabular-nums">{value}</span>
              <span className="text-xs text-muted">{note}</span>
            </div>
          ))}
        </section>
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-sm font-bold">Kept each day</h3>
          <PnlChart data={p.daily} />
        </div>
        {exposure.bets > 0 && (
          <p className="m-0 text-xs text-muted">
            Still open: {exposure.bets} real-money bet{exposure.bets === 1 ? "" : "s"}, staked {ngn(exposure.staked)}, could pay up to {ngn(exposure.potential)}.
          </p>
        )}
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Show as a table</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-xs tabular-nums">
              <thead>
                <tr className="text-left text-muted">
                  {["Day", "Stakes", "Paid out", "Kept", "Rewards", "Commission", "Deposits", "Withdrawals"].map((h) => (
                    <th key={h} className="border-b border-line px-2 py-1.5 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...p.daily].reverse().map((d) => (
                  <tr key={d.day} className="border-b border-line-soft">
                    <td className="px-2 py-1.5">{d.day}</td>
                    {[d.stakes, d.payouts, d.kept, d.rewards, d.commission, d.deposits, d.withdrawals].map((v, i) => (
                      <td key={i} className="px-2 py-1.5">
                        {ngn(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      <Card className="flex flex-col gap-3 border-2 border-orange/40 p-5">
        <CardTitle>Business report (Excel)</CardTitle>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-body">
          One Excel workbook for your accountant or the regulator, with a tab each for: the summary, profit by day, deposits vs withdrawals by day, the top 100 players,
          agent sales and cash, each game, and what promotions cost. Real money only, Nigeria time.
        </p>
        <div className="flex flex-wrap gap-2">
          {[
            [1, "Today"],
            [7, "Last 7 days"],
            [30, "Last 30 days"],
            [90, "Last 90 days"],
            [365, "Last year"],
          ].map(([d, label]) => (
            <a key={d} href={`/admin/reports/excel?days=${d}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-orange px-4 text-sm font-bold text-white no-underline hover:bg-blue">
              <FaDownload aria-hidden /> {label}
            </a>
          ))}
        </div>
      </Card>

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
