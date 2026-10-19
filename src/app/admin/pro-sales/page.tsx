import type { Metadata } from "next";
import { Card, CardTitle } from "@/components/ui/Card";
import { MetricCard } from "@/components/ui/MetricCard";
import { requireAdmin } from "@/server/auth";
import { getSettings } from "@/server/settings";
import { proSales } from "@/server/tipspro";

export const metadata: Metadata = { title: "Pro sales" };
export const dynamic = "force-dynamic";

const naira = (kobo: number) => `₦${Math.round(kobo / 100).toLocaleString("en-US")}`;
const shortDay = (d: string) => new Date(`${d}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });
const weekday = (d: string) => new Date(`${d}T12:00:00+01:00`).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", weekday: "short" });

export default async function ProSalesPage() {
  await requireAdmin("reports.export");
  const [s, cfg] = await Promise.all([proSales(), getSettings()]);
  const max = Math.max(1, ...s.daily.map((d) => d.income));
  const conv = s.trials30 ? Math.round((s.trialsPaid30 / s.trials30) * 100) : null;
  // Which weekday sells best (last 30 days), so promotions can go out the day before.
  const byWeekday = new Map<string, number>();
  for (const d of s.daily) byWeekday.set(weekday(d.day), (byWeekday.get(weekday(d.day)) ?? 0) + d.income);
  const best = [...byWeekday.entries()].sort((a, b) => b[1] - a[1])[0];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 text-2xl font-extrabold">Pro sales</h1>
        <p className="m-0 text-sm text-body">AI Tips Pro income, plans sold and free trials. Prices and the trial length are in Settings → Business.</p>
      </div>

      <section aria-label="Totals" className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-3">
        <MetricCard label="Pro income today" value={naira(s.today)} note="since midnight, Lagos" />
        <MetricCard label="Last 7 days" value={naira(s.week)} note={`${s.daily.slice(-7).reduce((t, d) => t + d.sold, 0)} plans sold`} />
        <MetricCard label="Last 30 days" value={naira(s.month)} note={cfg.dataCost > 0 ? `data costs ₦${cfg.dataCost.toLocaleString("en-US")} a month` : "no paid data feeds"} />
        <MetricCard label="Plans sold, 30 days" value={String(s.sold30.week + s.sold30.month + s.sold30.quarter + s.sold30.renewals)} note={`${s.sold30.week} weekly · ${s.sold30.month} monthly · ${s.sold30.quarter} 3-month · ${s.sold30.renewals} auto-renewed`} />
        <MetricCard label="Free trials, 30 days" value={String(s.trials30)} note={conv === null ? "no trials yet" : `${s.trialsPaid30} went on to pay (${conv}%)`} />
      </section>

      <Card className="flex flex-col gap-3 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle>Pro income per day, last 30 days</CardTitle>
          {best && best[1] > 0 && <span className="text-xs text-muted">Best day of the week: {best[0]}</span>}
        </div>
        <div className="flex h-44 items-end gap-0.5 border-b border-line" role="img" aria-label="Pro income per day for the last 30 days (also in the table below)">
          {s.daily.map((d) => (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end">
              <div className="w-full rounded-t-[4px] bg-orange transition-opacity group-hover:opacity-80" style={{ height: `${d.income > 0 ? Math.max(2, (d.income / max) * 100) : 0}%` }} />
              {/* Hover label: the day and its numbers (the hit area is the whole column, not just the bar). */}
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-card px-2 py-1 text-xs text-ink shadow group-hover:block">
                {shortDay(d.day)}: <strong>{naira(d.income)}</strong> · {d.sold} sold · {d.trials} trial{d.trials === 1 ? "" : "s"}
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-muted">
          <span>{shortDay(s.daily[0]!.day)}</span>
          <span>{shortDay(s.daily.at(-1)!.day)}</span>
        </div>
      </Card>

      <Card className="flex flex-col gap-2 p-5">
        <CardTitle>By week</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="py-2 font-semibold">Week starting</th>
                <th scope="col" className="py-2 text-right font-semibold">Income</th>
                <th scope="col" className="py-2 text-right font-semibold">Plans sold</th>
                <th scope="col" className="py-2 text-right font-semibold">Free trials</th>
              </tr>
            </thead>
            <tbody>
              {[...s.weekly].reverse().map((w) => (
                <tr key={w.start} className="border-t border-line">
                  <td className="py-2">{shortDay(w.start)}</td>
                  <td className="py-2 text-right font-bold tabular-nums">{naira(w.income)}</td>
                  <td className="py-2 text-right tabular-nums">{w.sold}</td>
                  <td className="py-2 text-right tabular-nums">{w.trials}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <details className="rounded-xl border border-line bg-card p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Every day as a table</summary>
        <table className="mt-2 w-full border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th scope="col" className="py-1.5 font-semibold">Day</th>
              <th scope="col" className="py-1.5 text-right font-semibold">Income</th>
              <th scope="col" className="py-1.5 text-right font-semibold">Plans sold</th>
              <th scope="col" className="py-1.5 text-right font-semibold">Free trials</th>
            </tr>
          </thead>
          <tbody>
            {[...s.daily].reverse().map((d) => (
              <tr key={d.day} className="border-t border-line">
                <td className="py-1.5">{weekday(d.day)} {shortDay(d.day)}</td>
                <td className="py-1.5 text-right tabular-nums">{naira(d.income)}</td>
                <td className="py-1.5 text-right tabular-nums">{d.sold}</td>
                <td className="py-1.5 text-right tabular-nums">{d.trials}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
