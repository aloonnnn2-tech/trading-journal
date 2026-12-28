"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import type { PerformancePoint } from "@/lib/dashboard/queries";
import {
  availableRanges,
  dayLabel,
  daysInRange,
  groupByDay,
  type PerformanceDay,
  type PerformanceRange,
} from "@/lib/dashboard/performance-view";
import { ChartSlot, chartUnavailable } from "@/components/ui/ChartSlot";
import { Num } from "@/components/ui/Num";
import { formatMoney } from "@/lib/format/money";
import { countOf } from "@/lib/format/count";

/** The line, its "Each day" caption and the bars: PerformancePlots' own height. */
const PLOTS_HEIGHT = 292;

const PerformancePlots = dynamic<{ shown: PerformanceDay[] }>(() =>
  import("./performance-plots").then((mod) => mod.PerformancePlots).catch(chartUnavailable),
);

/**
 * Two plots on one time axis: the running total as a plain line, and under it
 * what each day made or lost. The line has no colour of its own; green and red
 * belong to the figures and the days.
 */
export function PerformanceChart({
  data,
  timezone,
  today,
  limit,
}: {
  data: PerformancePoint[];
  timezone: string | null;
  /** YYYY-MM-DD in the user's timezone. */
  today: string;
  /** The most trades the page loads; reaching it means older ones exist. */
  limit: number;
}) {
  const capped = data.length >= limit;
  const days = useMemo(() => groupByDay(data, timezone), [data, timezone]);
  const [range, setRange] = useState<PerformanceRange>("all");
  const shown = useMemo(() => daysInRange(days, range, today), [days, range, today]);

  if (data.length === 0) {
    return <p className="flex h-48 items-center justify-center text-sm text-zinc-500">No closed trades yet.</p>;
  }

  const ranges = availableRanges(days, today, capped);
  const last = shown[shown.length - 1];
  const trades = shown.reduce((sum, day) => sum + day.trades, 0);
  const rangeName: Record<PerformanceRange, string> = {
    "30d": "30 days",
    "90d": "90 days",
    all: capped ? `Last ${limit} trades` : "All",
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="text-xl font-semibold leading-tight">
            <Num signed>{formatMoney(last.total, { sign: "always" })}</Num>
          </p>
          <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
            {countOf(trades, "closed trade")}, {dayLabel(shown[1].key)} to {dayLabel(last.key)}
          </p>
        </div>
        {ranges.length > 1 && (
          <div role="group" aria-labelledby="performance-period" className="flex gap-4 text-sm">
            <span id="performance-period" className="sr-only">Period</span>
            {ranges.map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={range === option}
                onClick={() => setRange(option)}
                className={`-my-1 border-b-2 py-2 transition-colors ${
                  range === option
                    ? "border-primary font-medium text-zinc-900 dark:text-zinc-50"
                    : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
                }`}
              >
                {rangeName[option]}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-3">
        <ChartSlot height={PLOTS_HEIGHT}>
          <PerformancePlots shown={shown} />
        </ChartSlot>
      </div>
    </div>
  );
}
