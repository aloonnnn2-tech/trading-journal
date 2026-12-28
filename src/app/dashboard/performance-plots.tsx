"use client";

import {
  BarChart,
  CartesianGrid,
  DefaultZIndexes,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ZIndexLayer,
  useXAxisScale,
  useYAxisScale,
} from "recharts";
import { dayLabel, moneyAxis, START_KEY, type PerformanceDay } from "@/lib/dashboard/performance-view";
import { CHART, TICK, TOOLTIP_STYLE } from "@/lib/theme/colors";
import { Num } from "@/components/ui/Num";
import { formatMoney } from "@/lib/format/money";
import { countOf } from "@/lib/format/count";

/** Both plots share these, so a day sits at the same x in each. */
const MARGIN = { top: 8, right: 0, bottom: 0, left: 8 };
const AXIS_WIDTH = 60;
const SYNC_ID = "dashboard-performance";
const MAX_BAR = 14;
/** The share of a day's slot left empty on each side of its bar. */
const BAR_GAP = 0.12;

// The grid draws no vertical lines, but without this it still works out where
// they would go, measuring every day's label one by one: 150ms of frozen page
// for 200 days on a slow phone.
const noVerticalLines = () => [];

/** The two plots of PerformanceChart, which loads this file after the page. */
export function PerformancePlots({ shown }: { shown: PerformanceDay[] }) {
  const last = shown[shown.length - 1];
  const totalAxis = moneyAxis(shown.map((day) => day.total), 4);
  const dayAxis = moneyAxis(shown.map((day) => day.pl), 4);

  return (
    <>
      <ResponsiveContainer width="100%" height={176}>
        <LineChart data={shown} margin={MARGIN} syncId={SYNC_ID}>
          <CartesianGrid stroke={CHART.grid} strokeWidth={1} vertical={false} verticalCoordinatesGenerator={noVerticalLines} syncWithTicks />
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
            stroke="var(--color-primary)"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            dot={false}
            activeDot={{ r: 4, fill: "var(--color-primary)", strokeWidth: 2, stroke: "var(--color-card)" }}
            isAnimationActive={false}
          />
          <ReferenceDot
            x={last.key}
            y={last.total}
            r={4}
            fill="var(--color-primary)"
            stroke="var(--color-card)"
            strokeWidth={2}
          />
        </LineChart>
      </ResponsiveContainer>

      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Each day</p>
      <ResponsiveContainer width="100%" height={92}>
        <BarChart data={shown} margin={{ ...MARGIN, top: 4 }} syncId={SYNC_ID}>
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
            // DayBars isn't a recharts series, so the axis has to use the domain as given.
            allowDataOverflow
            ticks={dayAxis.ticks}
            axisLine={false}
            tickLine={false}
            width={AXIS_WIDTH}
            tickFormatter={(value) => formatMoney(Number(value), { compact: true })}
          />
          <ReferenceLine y={0} stroke={CHART.axis} strokeWidth={1} />
          {/* The readout is on the line above; this one only marks the day. */}
          <Tooltip content={() => null} cursor={{ fill: CHART.grid }} />
          <DayBars days={shown} />
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

const round = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * One bar a day, each a single shape. Recharts' own <Bar> puts several
 * components around every bar, which froze a slow phone for 200ms at 200 days.
 * Same places and sizes as <Bar maxBarSize={14}> with barCategoryGap="12%".
 */
function DayBars({ days }: { days: PerformanceDay[] }) {
  const x = useXAxisScale();
  const y = useYAxisScale();
  const zero = y?.(0);
  const slotStart = x?.(days[0].key);
  const slotEnd = x?.(days[0].key, { position: "end" });
  if (!x || !y || zero === undefined || slotStart === undefined || slotEnd === undefined) return null;

  const slot = slotEnd - slotStart;
  const free = slot * (1 - 2 * BAR_GAP);
  const room = free > 1 ? Math.round(free) : free;
  const width = Math.min(room, MAX_BAR);
  const inset = slot * BAR_GAP + (room - width) / 2;

  return (
    <ZIndexLayer zIndex={DefaultZIndexes.bar}>
      <g>
        {days.map((day) => {
          const left = x(day.key);
          const top = y(day.pl);
          if (left === undefined || top === undefined || top === zero) return null;
          return (
            <path
              key={day.key}
              fill={day.pl < 0 ? CHART.neg : CHART.pos}
              d={`M ${round(left + inset)},${round(top)} h ${round(width)} v ${round(zero - top)} h ${round(-width)} Z`}
            />
          );
        })}
      </g>
    </ZIndexLayer>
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
