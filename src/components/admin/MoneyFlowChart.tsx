"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import type { AdminOverview } from "@/lib/types";
import { formatCompactMoney } from "@/lib/format";
import { useDarkMode } from "@/lib/useDarkMode";

export function MoneyFlowChart({ data }: { data: AdminOverview["moneyFlow"] }) {
  const dark = useDarkMode();
  const colors = { deposits: dark ? "#6370FF" : "#000F9A", investments: "#FF9300", withdrawals: dark ? "#4B5563" : "#D1D5DB" };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="m-0 text-base font-bold">Money flow</h2>
        <div className="flex flex-wrap gap-3.5 text-xs text-muted">
          {(
            [
              ["Deposits", colors.deposits],
              ["Investments", colors.investments],
              ["Withdrawals", colors.withdrawals],
            ] as const
          ).map(([label, c]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[2px]" style={{ background: c }} aria-hidden />
              {label}
            </span>
          ))}
        </div>
      </div>
      <div className="h-[200px] border-b border-line" role="img" aria-label="Money flow over the selected period: deposits, investments and withdrawals.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <XAxis dataKey="period" hide />
            <Tooltip
              cursor={{ fill: "rgba(127,127,127,.08)" }}
              formatter={(v) => formatCompactMoney(Number(v))}
              labelFormatter={(l) => `Up to ${l}`}
              contentStyle={{ borderRadius: 8, border: "1px solid #E5E7EB", fontSize: 12, fontFamily: "inherit", color: "#1F2937" }}
            />
            <Bar dataKey="deposits" name="Deposits" fill={colors.deposits} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="investments" name="Investments" fill={colors.investments} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="withdrawals" name="Withdrawals" fill={colors.withdrawals} radius={[3, 3, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
