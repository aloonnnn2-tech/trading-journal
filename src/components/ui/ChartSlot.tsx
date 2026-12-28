import { Suspense, type ReactNode } from "react";

// The chart library is loaded beside the page rather than as part of it, so
// the page is usable first. The slot holds the chart's exact height from the
// first paint: nothing moves when the drawing arrives.
//
// The Suspense is what lets the page go first. next/dynamic adds none of its
// own here, and without it the whole page around a chart ignores clicks until
// the chart's code is in.

export function ChartSlot({ height, children }: { height: number | string; children: ReactNode }) {
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <Suspense fallback={null}>{children}</Suspense>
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
