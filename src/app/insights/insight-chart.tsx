"use client";

import { countOf } from "@/lib/format/count";
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Cell } from "recharts";
import { CHART, TICK, TOOLTIP_STYLE } from "@/lib/theme/colors";

// Bars run sideways so every one keeps its label at any width: upright, the
// axis dropped names that didn't fit (a seven-emotion chart on a phone).
//
// The highlighted segment wears the ink colour; the comparison bars sit in the
// de-emphasis neutral so the story bar is the only loud thing on the card.
export function InsightChart({
  data,
  highlightLabel,
}: {
  data: { label: string; winRate: number; trades: number }[];
  highlightLabel: string;
}) {
  const chartData = data.map((d) => ({ ...d, winRatePercent: Math.round(d.winRate * 1000) / 10 }));

  const longest = Math.max(...chartData.map((d) => d.label.length));

  return (
    <ResponsiveContainer width="100%" height={chartData.length * 28 + 28}>
      <BarChart layout="vertical" data={chartData} margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barCategoryGap="30%">
        <CartesianGrid stroke={CHART.grid} strokeWidth={1} horizontal={false} />
        <XAxis
          type="number"
          domain={[0, 100]}
          tick={TICK}
          axisLine={false}
          tickLine={false}
          height={24}
          tickFormatter={(v) => `${v}%`}
        />
        <YAxis
          type="category"
          dataKey="label"
          interval={0}
          width={Math.min(140, longest * 7 + 12)}
          tick={{ ...TICK, fontFamily: "var(--font-inter)" }}
          axisLine={{ stroke: CHART.axis, strokeWidth: 1 }}
          tickLine={false}
        />
        <Tooltip
          cursor={{ fill: "var(--color-subtle)", opacity: 0.35 }}
          formatter={(value, _name, item) => [`${value}% (${countOf(item.payload.trades, "trade")})`, "Win rate"]}
          contentStyle={TOOLTIP_STYLE}
        />
        <Bar dataKey="winRatePercent" radius={[0, 3, 3, 0]} maxBarSize={16} isAnimationActive={false}>
          {chartData.map((d) => (
            <Cell key={d.label} fill={d.label === highlightLabel ? "var(--color-foreground)" : CHART.ref} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
