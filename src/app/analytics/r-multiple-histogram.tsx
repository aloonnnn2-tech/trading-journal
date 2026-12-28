"use client";

import dynamic from "next/dynamic";
import type { RMultipleBucket } from "@/lib/analytics/queries";
import { ChartSlot, chartUnavailable } from "@/components/ui/ChartSlot";

const RMultiplePlot = dynamic<{ data: RMultipleBucket[] }>(() =>
  import("./r-multiple-plot").then((mod) => mod.RMultiplePlot).catch(chartUnavailable),
);

export function RMultipleHistogram({ data }: { data: RMultipleBucket[] }) {
  const hasData = data.some((bucket) => bucket.count > 0);
  if (!hasData) {
    return (
      <p className="flex h-56 items-center justify-center text-sm text-zinc-500">
        No R-multiple data yet.
      </p>
    );
  }

  return (
    <ChartSlot height={320}>
      <RMultiplePlot data={data} />
    </ChartSlot>
  );
}
