"use client";

import { useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { Card, CardTitle } from "@/components/ui/Card";
import { cn } from "@/components/ui/cn";
import { formatMoney } from "@/lib/format";
import type { DashboardData, Range } from "@/lib/types";
import { useDarkMode } from "@/lib/useDarkMode";

const ranges: Range[] = ["1M", "6M", "1Y", "All"];
const PROJECTED = "#FFD8A3";

export function PerformanceCard({ performance }: { performance: DashboardData["performance"] }) {
  const [range, setRange] = useState<Range>("1Y");
  const dark = useDarkMode();
  const actualColor = dark ? "#6370FF" : "#000F9A";

  const series = performance[range];
  const data = [
    ...series.actual.map((p) => ({ ...p, projected: false })),
    ...series.projected.map((p) => ({ ...p, projected: true })),
  ];
  const isEmpty = series.actual.every((p) => p.value === 0);

  return (
    <Card className="flex flex-col gap-[18px] p-[22px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>Portfolio performance</CardTitle>
        <div role="radiogroup" aria-label="Time range" className="flex gap-1 rounded-full bg-page p-[3px]">
          {ranges.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              onClick={() => setRange(r)}
              className={cn(
                "min-h-8 rounded-full px-3 text-xs font-semibold transition-colors",
                range === r ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink",
              )}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {isEmpty ? (
        <div className="grid h-[180px] place-items-center border-b border-line px-4 text-center text-sm text-muted">
          Your performance chart appears after your first investment is valued.
        </div>
      ) : (
        <div
          className="h-[180px] border-b border-line"
          role="img"
          aria-label={`Portfolio performance, ${range}. Latest actual value ${formatMoney(series.actual.at(-1)?.value ?? 0)}. Blue bars are actual values; peach bars are projections and not guaranteed.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barCategoryGap={3} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <XAxis dataKey="date" hide />
              <Tooltip
                cursor={{ fill: "rgba(127,127,127,.08)" }}
                formatter={(v, _n, item) => [formatMoney(Number(v)), item.payload.projected ? "Projected (not guaranteed)" : "Actual"]}
                labelFormatter={(d) => new Date(String(d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                contentStyle={{ borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12, fontFamily: "inherit", color: "#1F2937" }}
              />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                {data.map((d) => (
                  <Cell key={`${d.projected ? "p" : "a"}${d.date}`} fill={d.projected ? PROJECTED : actualColor} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="flex flex-wrap gap-[18px] text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px]" style={{ background: actualColor }} aria-hidden />
          Actual value
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[2px] bg-peach" aria-hidden />
          Projected (not guaranteed)
        </span>
      </div>
    </Card>
  );
}
