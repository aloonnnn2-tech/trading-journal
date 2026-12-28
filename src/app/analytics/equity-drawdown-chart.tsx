"use client";

import dynamic from "next/dynamic";
import type { EquityPoint } from "@/lib/analytics/queries";
import { ChartSlot, chartUnavailable } from "@/components/ui/ChartSlot";

const EquityDrawdownPlot = dynamic<{ data: EquityPoint[] }>(() =>
  import("./equity-drawdown-plot").then((mod) => mod.EquityDrawdownPlot).catch(chartUnavailable),
);

export function EquityDrawdownChart({ data }: { data: EquityPoint[] }) {
  if (data.length === 0) {
    return (
      <p className="flex h-56 items-center justify-center text-sm text-zinc-500">
        No closed trades yet.
      </p>
    );
  }

  return (
    <ChartSlot height={360}>
      <EquityDrawdownPlot data={data} />
    </ChartSlot>
  );
}
