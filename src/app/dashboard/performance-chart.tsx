"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PerformancePoint } from "@/lib/dashboard/queries";
import {
  availableRanges,
  daysInRange,
  groupByDay,
  moneyAxis,
  START_KEY,
  type PerformanceDay,
  type PerformanceRange,
} from "@/lib/dashboard/performance-view";
import { CHART, TICK, TOOLTIP_STYLE } from "@/lib/theme/colors";
import { Num } from "@/components/ui/Num";
import { formatMoney } from "@/lib/format/money";
import { countOf } from "@/lib/format/count";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

// Locale-free, so the server and the browser print the same text.
function dayLabel(key: string): string {
  if (key === START_KEY) return "";
  const [, month, day] = key.split("-").map(Number);
  return `${MONTHS[month - 1]} ${day}`;
}

/** Both plots share these, so a day sits at the same x in each. */
const MARGIN = { top: 8, right: 0, bottom: 0, left: 8 };
const AXIS_WIDTH = 60;
const SYNC_ID = "dashboard-performance";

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
  const totalAxis = moneyAxis(shown.map((day) => day.total), 4);
  const dayAxis = moneyAxis(shown.map((day) => day.pl), 4);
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
                    ? "border-zinc-900 font-medium text-zinc-900 dark:border-zinc-100 dark:text-zinc-50"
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
        <ResponsiveContainer width="100%" height={176}>
          <LineChart data={shown} margin={MARGIN} syncId={SYNC_ID}>
            <CartesianGrid stroke={CHART.grid} strokeWidth={1} vertical={false} syncWithTicks />
            {/* Bands, like the bars below, so the two line up. */}
            <XAxis dataKey="key" scale="band" hide />
            <YAxis
              orientation="right"
              tick={TICK}
              domain={totalAxis.domain}
              ticks={totalAxis.ticks}
              axisLine={false}
              tickLine={false}
              width={AXIS_WIDTH}
              tickFormatter={(value) => formatMoney(Number(value), { compact: true })}
            />
            <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1} />
            <Tooltip content={<DayReadout />} cursor={{ stroke: CHART.ref, strokeWidth: 1 }} />
            <Line
              type="linear"
              dataKey="total"
              stroke="var(--foreground)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              dot={false}
              activeDot={{ r: 4, fill: "var(--foreground)", strokeWidth: 2, stroke: "var(--color-card)" }}
              isAnimationActive={false}
            />
            <ReferenceDot
              x={last.key}
              y={last.total}
              r={4}
              fill="var(--foreground)"
              stroke="var(--color-card)"
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>

        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Each day</p>
        <ResponsiveContainer width="100%" height={92}>
          <BarChart data={shown} margin={{ ...MARGIN, top: 4 }} syncId={SYNC_ID} barCategoryGap="12%">
            <XAxis
              dataKey="key"
              scale="band"
              tick={TICK}
              axisLine={false}
              tickLine={false}
              minTickGap={64}
              tickFormatter={(key) => dayLabel(String(key))}
            />
            <YAxis
              orientation="right"
              tick={TICK}
              domain={dayAxis.domain}
              ticks={dayAxis.ticks}
              axisLine={false}
              tickLine={false}
              width={AXIS_WIDTH}
              tickFormatter={(value) => formatMoney(Number(value), { compact: true })}
            />
            <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1} />
            {/* The readout is on the line above; this one only marks the day. */}
            <Tooltip content={() => null} cursor={{ fill: CHART.grid }} />
            <Bar dataKey="pl" maxBarSize={14} isAnimationActive={false}>
              {shown.map((day) => (
                <Cell key={day.key} fill={day.pl < 0 ? CHART.neg : CHART.pos} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Recharts passes `active` and `payload` in when it draws the tooltip. */
function DayReadout({ active, payload }: { active?: boolean; payload?: readonly { payload?: PerformanceDay }[] }) {
  const day = payload?.[0]?.payload;
  if (!active || !day || day.key === START_KEY) return null;
  return (
    <div style={TOOLTIP_STYLE} className="px-3 py-2">
      <p className="font-medium">
        {dayLabel(day.key)}, {countOf(day.trades, "trade")}
      </p>
      <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5">
        <dt className="text-zinc-500 dark:text-zinc-400">That day</dt>
        <dd className="text-right">
          <Num signed>{formatMoney(day.pl, { sign: "always" })}</Num>
        </dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Running total</dt>
        <dd className="text-right">
          <Num signed>{formatMoney(day.total, { sign: "always" })}</Num>
        </dd>
      </dl>
    </div>
  );
}
