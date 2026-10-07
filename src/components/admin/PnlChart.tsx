"use client";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCompactMoney, formatMoney } from "@/lib/format";
import { useDarkMode } from "@/lib/useDarkMode";
import type { PnlDay } from "@/server/queries/pnl";

const K = 100;

/**
 * What the house kept each day (stakes − payouts). One series, so no legend: the title names it. Losing days go below the line.
 * Orange steps are validated per mode (light #C26C00 ≥ 3:1 on white; dark #CC7400 inside the dark lightness band).
 */
export function PnlChart({ data }: { data: PnlDay[] }) {
  const dark = useDarkMode();
  const bar = dark ? "#CC7400" : "#C26C00";
  const muted = dark ? "#9CA3AF" : "#6B7280";
  const rows = data.map((d) => ({ ...d, label: d.day.slice(5).replace("-", "/"), keptN: d.kept / K }));

  return (
    <div className="h-[220px]" role="img" aria-label="Amount kept each day (stakes minus payouts). The same figures are in the table below.">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} barCategoryGap={2} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: muted }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tick={{ fontSize: 11, fill: muted }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => formatCompactMoney(Number(v))} />
          <ReferenceLine y={0} stroke={muted} strokeOpacity={0.5} />
          <Tooltip
            cursor={{ fill: "rgba(127,127,127,.10)" }}
            content={({ active, payload }) => {
              const d = active && payload?.[0] ? (payload[0].payload as (typeof rows)[number]) : null;
              if (!d) return null;
              return (
                <div className="rounded-lg border border-line bg-card px-3 py-2 text-xs text-ink shadow-card">
                  <div className="mb-1 font-bold">{d.day}</div>
                  <div>Kept: {formatMoney(d.kept / K)}</div>
                  <div className="text-muted">
                    Stakes {formatMoney(d.stakes / K)} · paid out {formatMoney(d.payouts / K)}
                  </div>
                </div>
              );
            }}
          />
          <Bar dataKey="keptN" name="Kept" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {rows.map((r) => (
              // Losing days hang below the line; round their outer end instead.
              <Cell key={r.day} fill={bar} radius={(r.keptN < 0 ? [0, 0, 4, 4] : [4, 4, 0, 0]) as unknown as number} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
