"use client";

import { Num } from "@/components/ui/Num";
import { useState } from "react";
import type { DailyPL } from "@/lib/dashboard/queries";
import { useMounted } from "@/lib/use-mounted";
import { formatMoney } from "@/lib/format/money";

// Locale-free month names: `toLocaleDateString` renders under Node's locale
// on the server and the browser's on the client, and the two need not agree.
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** What fits in a day's square: whole dollars, or "$1.2K" from a thousand up.
 *  The exact figure is in the tooltip and under the grid when tapped. */
function cellAmount(pl: number): string {
  const whole = Math.round(pl);
  return formatMoney(whole === 0 || Math.abs(whole) >= 1000 ? pl : whole, { sign: "always", compact: true });
}

// P/L heatmap calendar: wash opacity scales with the day's |P/L| relative to
// the month's largest move, so big days read at a glance. The exact figure
// lives in the tooltip (title) — color is reinforcement, not the only channel.
export function MonthlyCalendar({
  year,
  month,
  dailyPL,
}: {
  year: number;
  month: number; // 0-indexed
  dailyPL: DailyPL[];
}) {
  const byDay = new Map(dailyPL.map((d) => [d.day, d.dollar_pl]));
  const maxAbs = Math.max(1, ...dailyPL.map((d) => Math.abs(d.dollar_pl)));
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstWeekday = new Date(year, month, 1).getDay();
  // "Today" depends on the clock and the zone, so the highlight is applied
  // only after hydration; see use-mounted.ts.
  const mounted = useMounted();
  const today = new Date();
  const isThisMonth = mounted && today.getFullYear() === year && today.getMonth() === month;
  const monthLabel = `${MONTH_NAMES[month]} ${year}`;
  // A tapped day. The tooltip (title) is mouse-only; on a phone this line
  // under the grid is the only way to read a day's exact figure.
  const [picked, setPicked] = useState<number | null>(null);

  const cells: (number | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  return (
    <div data-shot="calendar">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{monthLabel}</p>
        <div className="flex items-center gap-3 text-xs text-zinc-500">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 bg-profit/70" /> Gain
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 bg-loss/70" /> Loss
          </span>
        </div>
      </div>
      {/* The day cells used to fade in on a 12ms stagger from `opacity: 0`.
          Across a 31-day month that is the P/L wash arriving a cell at a time
          on a panel whose whole job is to be read at a glance (issue 7 of
          docs/design-audit.md). */}
      <div className="grid grid-cols-7 gap-px text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
          <div key={i} className="pb-2 text-xs text-zinc-500 dark:text-zinc-400">
            {d}
          </div>
        ))}
        {cells.map((day, i) => {
          if (day === null) return <div key={i} />;
          const pl = byDay.get(day);
          const isToday = isThisMonth && day === today.getDate();
          // Wash strength: 0.12 floor so small days still register, scaled to the month's max.
          const strength = pl === undefined ? 0 : 0.12 + 0.48 * (Math.abs(pl) / maxAbs);
          const washColor =
            pl === undefined
              ? undefined
              : pl > 0
                ? `color-mix(in srgb, var(--chart-pos) ${Math.round(strength * 100)}%, transparent)`
                : pl < 0
                  ? `color-mix(in srgb, var(--chart-neg) ${Math.round(strength * 100)}%, transparent)`
                  : "color-mix(in srgb, var(--chart-muted) 20%, transparent)";
          return (
            <button
              type="button"
              key={i}
              onClick={() => setPicked(pl !== undefined ? day : null)}
              aria-label={pl !== undefined ? `${MONTH_NAMES[month]} ${day}: ${formatMoney(pl, { sign: "always" })}` : undefined}
              className={`flex min-h-11 min-w-0 cursor-default flex-col justify-between overflow-hidden border-t border-zinc-200 p-1 text-left leading-none dark:border-subtle ${
                isToday ? "border-t-2 !border-zinc-900 dark:!border-zinc-100" : ""
              }`}
              style={washColor ? { background: washColor } : undefined}
              title={pl !== undefined ? formatMoney(pl, { sign: "always" }) : undefined}
            >
              <span className={`tnum font-mono text-[11px] ${pl === undefined ? "text-zinc-500" : "text-zinc-900 dark:text-zinc-50"} ${isToday ? "font-bold" : ""}`}>
                {day}
              </span>
              {pl !== undefined && (
                <span className="tnum whitespace-nowrap font-mono text-[10px] font-medium tracking-tighter text-zinc-950 dark:text-white sm:text-[11px]">
                  {cellAmount(pl)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {picked !== null && byDay.has(picked) && (
        <p role="status" className="mt-2 text-center text-xs text-zinc-600 dark:text-zinc-300">
          {MONTH_NAMES[month]} {picked}:{" "}
          <Num signed>{formatMoney(byDay.get(picked), { sign: "always" })}</Num>
        </p>
      )}
    </div>
  );
}
