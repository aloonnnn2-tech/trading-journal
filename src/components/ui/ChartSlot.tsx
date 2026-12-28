import type { ReactNode } from "react";

// The chart library is loaded beside the page rather than as part of it, so
// the page is usable first. The slot holds the chart's exact height from the
// first paint: nothing moves when the drawing arrives.

export function ChartSlot({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div className="w-full min-w-0" style={{ height }}>
      {children}
    </div>
  );
}

function ChartUnavailable() {
  return (
    <p role="status" className="flex h-full items-center justify-center text-center text-sm text-zinc-500">
      The chart couldn&apos;t load. Refresh the page to try again.
    </p>
  );
}

/** For a chart import's `.catch`: a dropped download costs the chart, not the page. */
export const chartUnavailable = () => ChartUnavailable;
