"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EquityCurve } from "@/lib/equity/build";
import { formatR } from "@/lib/format/figure";
import { formatMoney } from "@/lib/format/money";
import { TICK, TOOLTIP_STYLE } from "@/lib/theme/colors";

/** The drawing of PerformancePanel, which loads this file after the page. */
export function PerformancePlot({ points }: { points: EquityCurve["points"] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-subtle)" vertical={false} />
        <XAxis dataKey="date" tick={TICK} minTickGap={40} />
        {/* Two axes, because dollars and R are not comparable quantities
            and forcing them onto one scale would make the smaller line
            look flat regardless of what it did. */}
        <YAxis
          yAxisId="money"
          tick={TICK}
          width={70}
          tickFormatter={(v) => formatMoney(Number(v), { compact: true })}
        />
        <YAxis yAxisId="r" orientation="right" tick={TICK} width={50} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          formatter={(value, name) => {
            const amount = Number(value);
            if (name === "cumulativeR") {
              return [formatR(amount, 1), "Cumulative R"];
            }
            return [
              formatMoney(amount),
              name === "accountEquity" ? "Account balance" : "From trading",
            ];
          }}
        />
        <Area
          yAxisId="money"
          type="monotone"
          dataKey="accountEquity"
          stroke="var(--color-primary)"
          strokeWidth={2}
          fill="none"
          dot={false}
        />
        <Line
          yAxisId="money"
          type="monotone"
          dataKey="cumulativePL"
          stroke="var(--color-profit)"
          strokeWidth={1.5}
          dot={false}
        />
        <Line
          yAxisId="r"
          type="monotone"
          dataKey="cumulativeR"
          stroke="var(--chart-muted)"
          strokeWidth={1.5}
          strokeDasharray="4 3"
          dot={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
