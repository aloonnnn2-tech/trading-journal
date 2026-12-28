"use client";

import dynamic from "next/dynamic";
import { ChartSlot, chartUnavailable } from "@/components/ui/ChartSlot";

interface InsightChartProps {
  data: { label: string; winRate: number; trades: number }[];
  highlightLabel: string;
}

const InsightPlot = dynamic<InsightChartProps>(() =>
  import("./insight-plot").then((mod) => mod.InsightPlot).catch(chartUnavailable),
);

/** One row per bar, plus the axis. The drawing itself is in insight-plot.tsx. */
export function InsightChart(props: InsightChartProps) {
  return (
    <ChartSlot height={props.data.length * 28 + 28}>
      <InsightPlot {...props} />
    </ChartSlot>
  );
}
